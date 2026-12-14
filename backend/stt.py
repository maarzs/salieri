"""Local, bounded microphone capture and lazy Whisper transcription."""

import asyncio
import contextlib
import io
import logging
import math
import os
import threading
import time
import wave

logger = logging.getLogger("salieri.stt")

try:
    import pyaudio
except (ImportError, OSError):
    pyaudio = None

try:
    from faster_whisper import WhisperModel
except (ImportError, OSError):
    WhisperModel = None

HAS_PYAUDIO = pyaudio is not None
HAS_WHISPER = WhisperModel is not None
RATE = 16_000
BLOCK = 320  # 20 ms mono PCM16
MAX_SECONDS = 60
WAIT_SECONDS = 12


class _Activity:
    """Detect sustained speech and pauses from the energy of each PCM block."""

    def __init__(self):
        self.level = 0.0
        self.noise = 70.0
        self.voiced = self.quiet = self.total = 0
        self.heard_voice = False

    def feed(self, pcm: bytes) -> str | None:
        samples = memoryview(pcm).cast("h")
        count = len(samples)
        if not count:
            raise OSError("No audio samples from microphone")
        rms = math.sqrt(sum(s * s for s in samples) / count)
        self.level = max(self.level * .84, min(1.0, rms / 4500))
        self.total += count
        if rms > max(180, self.noise * (1.8 if self.heard_voice else 2.8)):
            self.voiced += count
            self.quiet = 0
            if self.voiced >= RATE * .12:
                self.heard_voice = True
        else:
            self.noise = .97 * self.noise + .03 * rms
            self.quiet += count
            if self.quiet > RATE * .08:
                self.voiced = 0
        if self.total >= RATE * MAX_SECONDS:
            return "limit"
        if self.heard_voice and self.quiet >= RATE * .9:
            return "speech"
        if not self.heard_voice and self.total >= RATE * WAIT_SECONDS:
            return "timeout"
        return None


class _Capture:
    """One reader owns its stream until it closes, even during cancellation."""

    def __init__(self):
        self.activity = _Activity()
        self.frames = bytearray()
        self.stop = threading.Event()
        self.done = threading.Event()
        self.hands_free = False
        self.reason = "cancelled"
        self.error = None
        self.last_read = None

    def read(self, audio, stream):
        try:
            self.last_read = time.monotonic()
            while not self.stop.is_set():
                data = stream.read(BLOCK, exception_on_overflow=False)
                self.last_read = time.monotonic()
                reason = self.activity.feed(data)
                self.frames.extend(data)
                if reason == "limit" or (reason and self.hands_free):
                    self.reason = reason
                    break
        except Exception as exc:
            self.error = exc
        finally:
            with contextlib.suppress(Exception):
                stream.stop_stream()
            with contextlib.suppress(Exception):
                stream.close()
            with contextlib.suppress(Exception):
                audio.terminate()
            self.done.set()

    def check(self):
        if self.error:
            raise RuntimeError("Microphone disconnected. Check your input device and retry.") from self.error


class STTEngine:
    def __init__(self):
        self.model_size = os.getenv("SALIERI_STT_MODEL", "small")
        self.model = None
        self._capture = None
        self._lock = threading.Lock()
        self._inference = threading.Lock()
        self._generation = 0

    @property
    def recording(self):
        capture = self._capture
        return bool(capture and not capture.stop.is_set() and not capture.done.is_set())

    @property
    def level(self):
        capture = self._capture
        return capture.activity.level if capture and not capture.done.is_set() else 0.0

    def start_listening(self):
        """Open the microphone. Call via asyncio.to_thread from async code."""
        if not HAS_PYAUDIO:
            raise RuntimeError("Microphone support is unavailable. Install PyAudio.")
        if not HAS_WHISPER:
            raise RuntimeError("Speech recognition is unavailable. Install faster-whisper.")
        with self._lock:
            if self.recording:
                return
            capture = _Capture()
            audio = stream = None
            try:
                audio = pyaudio.PyAudio()
                stream = audio.open(format=pyaudio.paInt16, channels=1, rate=RATE,
                                    input=True, frames_per_buffer=BLOCK)
                threading.Thread(target=capture.read, args=(audio, stream), daemon=True).start()
            except Exception as exc:
                if stream is not None:
                    with contextlib.suppress(Exception):
                        stream.close()
                if audio is not None:
                    with contextlib.suppress(Exception):
                        audio.terminate()
                raise RuntimeError("Cannot open microphone. Check the default input device and microphone access.") from exc
            self._generation += 1
            self._capture = capture

    async def wait_for_utterance(self, *, hands_free=True) -> str:
        """Wait for speech plus silence, no speech, time limit or cancellation."""
        capture = self._capture
        if not capture:
            return "cancelled"
        capture.hands_free = hands_free
        while not capture.done.is_set() and capture is self._capture:
            # Some drivers hang on read after unplugging. A sample-count
            # limit alone cannot release a waiter when no frames arrive.
            if capture.last_read is not None and time.monotonic() - capture.last_read > 3:
                capture.stop.set()
                raise RuntimeError("Microphone stopped responding. Reconnect it and retry.")
            await asyncio.sleep(.04)
        if capture is not self._capture:
            return "cancelled"
        capture.check()
        return capture.reason

    def cleanup(self):
        """Discard the active recording and invalidate any pending transcript."""
        with self._lock:
            self._generation += 1
            capture, self._capture = self._capture, None
            if capture:
                capture.stop.set()
                capture.done.wait(timeout=2)

    async def stop_and_transcribe(self) -> str | None:
        """Finish one turn. Joining the reader and decoding happen off the loop."""
        with self._lock:
            capture, self._capture = self._capture, None
            generation = self._generation
        if not capture:
            return None
        capture.stop.set()
        if not await asyncio.to_thread(capture.done.wait, 2):
            raise RuntimeError("Microphone did not respond. Reconnect it and retry.")
        capture.check()
        if not capture.activity.heard_voice or generation != self._generation:
            return None
        result = await asyncio.to_thread(self._transcribe, capture.frames)
        return result if generation == self._generation else None

    def _transcribe(self, frames):
        # The generator performs inference during iteration. Keep that work and
        # model initialization on the worker. No recording is written to disk.
        with self._inference, io.BytesIO() as recording:
            with wave.open(recording, "wb") as wav:
                wav.setnchannels(1)
                wav.setsampwidth(2)
                wav.setframerate(RATE)
                wav.writeframes(frames)
            recording.seek(0)
            if self.model is None:
                try:
                    self._load_model()
                except Exception as exc:
                    raise RuntimeError("Could not load Whisper. Check your connection for the first model download.") from exc
            segments, _ = self.model.transcribe(recording, beam_size=3, vad_filter=True)
            return " ".join(segment.text.strip() for segment in segments).strip() or None

    def _load_model(self):
        device, precision = "cpu", "int8"
        try:
            import torch
            if torch.cuda.is_available():
                device, precision = "cuda", "float16"
        except (ImportError, OSError):
            pass
        self.model = WhisperModel(self.model_size, device=device, compute_type=precision)
        logger.info("STT: Whisper loaded (%s, %s)", self.model_size, device)
