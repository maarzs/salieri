"""Local, bounded microphone capture and lazy Whisper transcription."""

import asyncio
import contextlib
import io
import importlib.util
import logging
import math
import os
import threading
import time
import wave

from idle_cache import IdleCache

logger = logging.getLogger("salieri.stt")

# Discovery does not load native libraries. A broken native installation is
# detected on first use and updates the corresponding capability flag.
pyaudio = None
WhisperModel = None
HAS_PYAUDIO = importlib.util.find_spec("pyaudio") is not None
HAS_WHISPER = importlib.util.find_spec("faster_whisper") is not None


def _get_pyaudio():
    global pyaudio, HAS_PYAUDIO
    if not HAS_PYAUDIO:
        return None
    if pyaudio is None:
        try:
            import pyaudio as module
            pyaudio = module
        except (ImportError, OSError):
            HAS_PYAUDIO = False
    return pyaudio


def _get_whisper():
    global WhisperModel, HAS_WHISPER
    if not HAS_WHISPER:
        return None
    if WhisperModel is None:
        try:
            from faster_whisper import WhisperModel as model
            WhisperModel = model
        except (ImportError, OSError):
            HAS_WHISPER = False
    return WhisperModel


RATE = 16_000
BLOCK = 320  # 20 ms mono PCM16
MAX_SECONDS = 60
WAIT_SECONDS = 12


class MicrophoneError(RuntimeError):
    """A capture error with a message suitable for the input test."""


class MicrophoneTimeout(MicrophoneError):
    """The driver stopped delivering samples without reporting a disconnect."""


def _inputs(audio):
    # Keep the full Windows endpoint names used in saved settings. Some
    # DirectSound drivers return unpaced blocks for blocking PyAudio reads.
    devices = {}
    for index in range(audio.get_device_count()):
        info = audio.get_device_info_by_index(index)
        if not info["maxInputChannels"]:
            continue
        host = audio.get_host_api_info_by_index(info["hostApi"])["name"]
        name = info["name"].strip()
        if name in ("Primary Sound Capture Driver", "Microsoft Sound Mapper - Input"):
            continue
        devices.setdefault(host, []).append((name, index))
    full = devices.get("Windows DirectSound")
    mme = devices.get("MME")
    if not full or not mme:
        return full or mme or next(iter(devices.values()), [])

    # MME limits a device label to 31 characters. Only remap one-to-one
    # matches; shared prefixes must never redirect a user to a different mic.
    def mme_label(name):
        return name[:31].strip()

    inputs = []
    for name, index in full:
        label = mme_label(name)
        matches = [i for short, i in mme if short in (name, label)]
        if len(matches) == 1 and sum(mme_label(n) == label for n, _ in full) == 1:
            index = matches[0]
        inputs.append((name, index))
    return inputs


def list_microphones():
    if not _get_pyaudio():
        return []
    audio = pyaudio.PyAudio()
    try:
        return sorted({name for name, _ in _inputs(audio)})
    finally:
        audio.terminate()


def _open_input(selected):
    """Resolve a saved name on each fresh PortAudio snapshot, never by old index."""
    for attempt in range(2):
        audio = None
        try:
            audio = pyaudio.PyAudio()
            index = None
            if selected:
                matches = [i for name, i in _inputs(audio) if name == selected]
                if len(matches) != 1:
                    raise MicrophoneError("Input missing or ambiguous")
                index = matches[0]
            stream = audio.open(format=pyaudio.paInt16, channels=1, rate=RATE,
                                input=True, input_device_index=index, frames_per_buffer=BLOCK)
            return audio, stream
        except Exception as exc:
            if audio is not None:
                with contextlib.suppress(Exception):
                    audio.terminate()
            # A headset can move between enumeration and open. Retry a driver
            # failure once, before any capture, and only for the same name.
            if not selected or attempt or not isinstance(exc, OSError):
                raise


class _Activity:
    """Detect sustained speech and pauses from the energy of each PCM block."""

    def __init__(self, sensitivity=50, silence=900):
        self.threshold = 2 ** ((50 - sensitivity) / 30)
        self.pause = RATE * silence // 1000
        self.level = 0.0
        self.noise = 70.0
        self.voiced = self.quiet = self.total = 0
        self.heard_voice = False
        self.speech_samples = 0

    def feed(self, pcm: bytes) -> str | None:
        samples = memoryview(pcm).cast("h")
        count = len(samples)
        if not count:
            raise OSError("No audio samples from microphone")
        rms = math.sqrt(sum(s * s for s in samples) / count)
        self.level = max(self.level * .84, min(1.0, rms / 4500))
        self.total += count
        if rms > max(180 * self.threshold, self.noise * max(1.2, self.threshold * (1.8 if self.heard_voice else 2.8))):
            self.voiced += count
            self.speech_samples += count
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
        # Short commands can finish sooner at the default setting. Keep
        # explicit thresholds and long dictation pauses intact.
        pause = self.pause
        if pause == RATE * 900 // 1000 and self.speech_samples < RATE:
            pause = RATE * 700 // 1000
        if self.heard_voice and self.quiet >= pause:
            return "speech"
        if not self.heard_voice and self.total >= RATE * WAIT_SECONDS:
            return "timeout"
        return None


class _Capture:
    """One reader owns its stream until it closes, even during cancellation."""

    def __init__(self, sensitivity=50, silence=900, denoise=True):
        self.activity = _Activity(sensitivity, silence)
        self.suppress = denoise
        self.gain = 1.0
        self.frames = bytearray()
        self.stop = threading.Event()
        self.done = threading.Event()
        self.hands_free = False
        self.reason = "cancelled"
        self.error = None
        self.last_read = None

    def read(self, audio, stream):
        try:
            started = self.last_read = time.monotonic()
            while not self.stop.is_set():
                data = stream.read(BLOCK, exception_on_overflow=False)
                self.last_read = time.monotonic()
                # Allow a full second of queued input, but reject a broken
                # driver racing to the one-minute cap with invalid samples.
                if self.activity.total > RATE * (self.last_read - started + 1):
                    raise MicrophoneError(
                        "Invalid microphone timing. Try Windows default input or another input in Settings > Voice."
                    )
                reason = self.activity.feed(data)
                if self.suppress:
                    # Soft gate between words. Never attenuate a speech onset,
                    # and let the first 120 ms of each pause decay naturally.
                    active = self.activity.quiet < RATE * .12
                    floor = max(.06, min(.16, 8 / max(1, self.activity.noise)))
                    self.gain = 1.0 if active else max(floor, self.gain * .72)
                    if self.gain < 1:
                        samples = memoryview(bytearray(data)).cast("h")
                        for i, value in enumerate(samples):
                            samples[i] = int(value * self.gain)
                        data = samples.cast("B")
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
        if isinstance(self.error, MicrophoneError):
            raise self.error
        if self.error:
            raise RuntimeError("Microphone disconnected. Check your input device and retry.") from self.error
        # Both the settings meter and normal capture need a wall-clock bound.
        # A frozen driver can leave the last good meter reading in place.
        if (not self.done.is_set() and not self.stop.is_set() and self.last_read is not None
                and time.monotonic() - self.last_read > 3):
            self.stop.set()
            raise MicrophoneTimeout("Microphone stopped responding. Reconnect it and retry.")


class STTEngine:
    def __init__(self):
        self.model_size = os.getenv("SALIERI_STT_MODEL", "small")
        self.language = "auto"
        self.mic_input = ""
        self.model = None
        self._loaded_size = self.model_size
        self._capture = None
        self._lock = threading.Lock()
        self._inference = threading.Lock()
        self._cache = IdleCache(self._inference, self._release_model)
        self._generation = 0
        self.configure({})
        self.local_only = False
        self.model_status = ""

    def configure(self, settings):
        self.sensitivity = max(0, min(100, int(settings.get("stt_sensitivity", 50))))
        self.silence = max(400, min(2500, int(settings.get("stt_silence", 900))))
        self.denoise = settings.get("stt_denoise", True)
        # Keep prompts bounded and plain text; vocabulary is never interpreted
        # as an instruction and remains entirely local to Whisper.
        vocabulary = settings.get("stt_vocabulary", "")
        if not isinstance(vocabulary, str):
            vocabulary = ""
        vocabulary = " ".join("".join(ch if ch.isprintable() else " " for ch in vocabulary).split())[:320]
        self.vocabulary = vocabulary

    async def partial(self):
        capture = self._capture
        if not capture or not self.recording or not capture.activity.heard_voice or self._inference.locked():
            return None
        # Bound speculative work for long utterances. Only final decoding may
        # download a model. Partial text never enters chat or persisted memory.
        copy = capture.frames[-RATE * 2 * 10:]
        text = await asyncio.to_thread(self._transcribe, copy, True)
        if text and capture is self._capture and self.recording:
            return ("… " if len(capture.frames) > len(copy) else "") + text

    @property
    def recording(self):
        capture = self._capture
        return bool(capture and not capture.stop.is_set() and not capture.done.is_set())

    @property
    def level(self):
        capture = self._capture
        if not capture:
            return 0.0
        capture.check()
        if capture.done.is_set() or capture.stop.is_set():
            return 0.0
        return capture.activity.level

    def start_listening(self):
        """Open the microphone. Call via asyncio.to_thread from async code."""
        if not _get_pyaudio():
            raise RuntimeError("Microphone support is unavailable. Install PyAudio.")
        if not HAS_WHISPER or (self.model is None and _get_whisper() is None):
            raise RuntimeError("Speech recognition is unavailable. Install faster-whisper.")
        with self._lock:
            if self.recording:
                return
            capture = _Capture(self.sensitivity, self.silence, self.denoise)
            audio = stream = None
            try:
                audio, stream = _open_input(self.mic_input)
                threading.Thread(target=capture.read, args=(audio, stream), daemon=True).start()
            except Exception as exc:
                if stream is not None:
                    with contextlib.suppress(Exception):
                        stream.close()
                if audio is not None:
                    with contextlib.suppress(Exception):
                        audio.terminate()
                if self.mic_input:
                    raise RuntimeError("Cannot open selected microphone. Reconnect it or select another input in Settings > Voice.") from exc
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
            capture.check()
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

    def _release_model(self):
        self.model = None

    def _transcribe(self, frames, partial=False):
        # The generator performs inference during iteration. Keep that work and
        # model initialization on the worker. No recording is written to disk.
        with self._cache.use(), io.BytesIO() as recording:
            with wave.open(recording, "wb") as wav:
                wav.setnchannels(1)
                wav.setsampwidth(2)
                wav.setframerate(RATE)
                wav.writeframes(frames)
            recording.seek(0)
            size, language = self.model_size, self.language
            if self._loaded_size != size:
                self.model = None
            if self.model is None:
                try:
                    if partial or self.local_only:
                        self._load_model(size, local_only=True)
                    else:
                        self.model_status = f"Loading Whisper {size}…"
                        self._load_model(size)
                    self._loaded_size = size
                except Exception as exc:
                    if partial:
                        return None
                    if self.local_only:
                        raise RuntimeError("Local Only requires an installed Whisper model. Check Settings > Voice.") from exc
                    raise RuntimeError("Could not load Whisper. Check your connection for the first model download.") from exc
                finally:
                    self.model_status = ""
            prompt = ", ".join(part for part in ("Salieri", "Maestro", self.vocabulary) if part)
            segments, _ = self.model.transcribe(
                recording, language=None if language == "auto" else language,
                beam_size=1 if partial else 5, vad_filter=True, condition_on_previous_text=False,
                initial_prompt=prompt,
            )
            return " ".join(segment.text.strip() for segment in segments).strip() or None

    def _load_model(self, size, local_only=False):
        device, precision = "cpu", "int8"
        try:
            import torch
            if torch.cuda.is_available():
                device, precision = "cuda", "float16"
        except (ImportError, OSError):
            pass
        from voice_models import MODELS, ensure_model, installed
        if size in MODELS:
            if local_only and not installed(size):
                raise FileNotFoundError(size)
            if not local_only:
                if not installed(size):
                    self.model_status = f"Downloading Whisper {size}…"
                    ensure_model(size)
                self.model_status = f"Loading Whisper {size}…"
            local_only = True
        model_class = _get_whisper()
        if model_class is None:
            raise RuntimeError("Speech recognition is unavailable. Install faster-whisper.")
        self.model = model_class(size, device=device, compute_type=precision, local_files_only=local_only)
        logger.info("STT: Whisper loaded (%s, %s)", size, device)
