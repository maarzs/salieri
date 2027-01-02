"""Local character speech. Model assets are installed at build time only."""
import asyncio
import base64
from datetime import datetime
from functools import lru_cache
import io
import logging
import os
from pathlib import Path
import re
import textwrap
import threading
import wave

from idle_cache import IdleCache

logger = logging.getLogger("salieri.tts")
MODEL_DIR = Path(__file__).resolve().parent / "speech_model"
_inference = threading.Lock()


def _release_voice():
    _style.cache_clear()
    _load_synth.cache_clear()


_voice_cache = IdleCache(_inference, _release_voice)


def spoken_text(text: str) -> str:
    """Avoid reading markup, long URLs and literal code aloud."""
    text = re.sub(r'\x60{3}[\s\S]*?(?:\x60{3}|$)', 'See the code in chat.', text)
    text = re.sub(r'!?\[([^\]]+)\]\(https?://[^)]+\)', r'\1', text)
    text = re.sub(r'https?://\S+', 'the link in chat', text)
    text = re.sub(r'(?m)^\s*(?:#{1,6}|[-*>])\s+', '', text)
    text = re.sub(r'(\*{1,2}|__|\x60)([^\n]+?)\1', r'\2', text)
    return re.sub(r'\s+', ' ', text).strip()


@lru_cache(maxsize=1)
def _load_synth():
    from supertonic import TTS

    return TTS(model="supertonic-3", model_dir=MODEL_DIR, auto_download=False,
               intra_op_num_threads=3, inter_op_num_threads=1)


@lru_cache(maxsize=2)
def _style(voice):
    return _load_synth().get_voice_style(voice)


def _chibi_delivery(voice, speed):
    # Give each character a different register and rhythm. Slow the model
    # before resampling so the higher pitch doesn't rush the words.
    pitch, pace = (1.48, 1.38) if voice == "M4" else (1.35, 1.21)
    target = speed * pace
    # At the bottom of the slider the model can't go below 0.7x. Ease
    # the pitch shift there so slower settings still slow down speech.
    model_speed = max(.7, target / pitch)
    return model_speed, target / model_speed


def _raise_pitch(data, ratio):
    import numpy as np

    samples = data.reshape(-1)
    if not samples.size:
        return samples
    # Low-pass before downsampling, retaining the original WAV sample rate.
    taps = np.sinc(np.arange(-15, 16) / ratio) * np.hanning(31)
    filtered = np.convolve(samples, (taps / taps.sum()).astype(np.float32), mode="full")
    filtered = filtered[15:15 + samples.size]
    return np.interp(np.arange(0, samples.size, ratio), np.arange(samples.size), filtered)


def _expression(text, voice, hour):
    """Small variations in pacing, register and volume. No text is sent out."""
    if hour >= 22 or hour < 6:
        return .91, .975, .76
    if text.endswith("?"):
        return .96, 1.045 if voice == "F4" else 1.025, 1.
    if text.endswith("!"):
        return (1.035, 1.025, 1.) if voice == "F4" else (.95, 1.04, 1.)
    return 1., 1., 1.


def _render(text, voice, speed, language):
    import numpy as np

    # One session shared by chat, reminders, previews and calls.
    with _voice_cache.use():
        synth = _load_synth()
        _, unsupported = synth.model.text_processor.validate_text(text)
        if unsupported:
            text = text.translate({ord(c): " " for c in unsupported}).strip()
        if not text:
            return b"", synth.sample_rate
        model_speed, pitch = _chibi_delivery(voice, speed)
        pace, lift, volume = _expression(text, voice, datetime.now().hour)
        data, _ = synth.synthesize(text, _style(voice), lang=language, total_steps=6,
                                   speed=max(.7, min(2., model_speed * pace / lift)))
        data = _raise_pitch(data, pitch * lift) * volume
        return (np.clip(data, -1, 1) * 32767).astype("<i2").tobytes(), synth.sample_rate


class TTSEngine:
    def __init__(self):
        self.engine = "bundled"
        self.local_only = True
        self.eleven_key = self.eleven_female = self.eleven_male = ""
        self.eleven_model = "eleven_flash_v2_5"
        self.speaker = 1
        self.voice = "F4"
        self.rate = "-5%"
        self.language = "en"
        self.enabled = os.getenv("SALIERI_TTS_ENABLED", "true").lower() not in ("false", "0", "no")

    def configure_output(self, settings):
        self.local_only = bool(settings.get("local_only", True))
        self.eleven_key = settings.get("eleven_key", "")
        self.eleven_female = settings.get("eleven_female", "")
        self.eleven_male = settings.get("eleven_male", "")
        self.eleven_model = settings.get("eleven_model", "eleven_flash_v2_5")

    @property
    def cloud(self):
        voice_id = self.eleven_male if self.voice == "M4" else self.eleven_female
        return self.engine == "elevenlabs" and not self.local_only and bool(self.eleven_key and voice_id)

    @property
    def speed(self):
        return max(.7, min(1.75, 1 + int(self.rate[:-1]) / 100))

    async def stream(self, text):
        if not self.cloud or not self.enabled:
            return
        from eleven_voice import stream_speech
        voice = self.eleven_male if self.voice == "M4" else self.eleven_female
        async for packet in stream_speech(spoken_text(text), voice, self.eleven_key,
                                          self.eleven_model, self.speed):
            yield packet

    def set_enabled(self, enabled: bool) -> bool:
        self.enabled = bool(enabled)
        return self.enabled

    def set_voice(self, voice: str = "", rate: str = "") -> None:
        # Only packaged styles can be selected, never an arbitrary file path.
        self.voice = "M4" if voice == "M4" else "F4"
        if rate and re.fullmatch(r"[+-]?\d{1,3}%", str(rate)):
            self.rate = rate

    async def generate(self, text: str) -> str | None:
        if not self.enabled or not text.strip():
            return None
        speed = self.speed
        voice, language = self.voice, self.language
        try:
            if self.cloud:
                # Single-file previews. Normal conversation uses stream() directly.
                with io.BytesIO() as buf:
                    with wave.open(buf, "wb") as wav:
                        wav.setnchannels(1)
                        wav.setsampwidth(2)
                        wav.setframerate(24000)
                        async for packet in self.stream(text):
                            with wave.open(io.BytesIO(base64.b64decode(packet["audio"]))) as part:
                                wav.writeframesraw(part.readframes(part.getnframes()))
                        if not wav.getnframes():
                            return None
                    return base64.b64encode(buf.getvalue()).decode("ascii")
            if self.engine == "qwen" and language == "en":
                from enhanced_voice import installed, synthesize
                if installed():
                    return await synthesize(spoken_text(text), voice, speed)
            if self.engine not in ("bundled", "elevenlabs", "qwen"):
                from local_voice import synthesize
                return await synthesize(self.engine, self.speaker, spoken_text(text), speed)
            # Bound each inference so cancelled turns stop queuing work quickly.
            with io.BytesIO() as stream:
                with wave.open(stream, "wb") as wav:
                    wav.setnchannels(1)
                    wav.setsampwidth(2)
                    wav.setframerate(44100)
                    for part in textwrap.wrap(spoken_text(text), width=220, break_on_hyphens=False):
                        pcm, rate = await asyncio.to_thread(_render, part, voice, speed, language)
                        if not pcm:
                            continue
                        if not wav.getnframes():
                            wav.setframerate(rate)
                        else:
                            wav.writeframesraw(bytes(int(rate * .15) * 2))
                        wav.writeframesraw(pcm)
                    if not wav.getnframes():
                        return None
                return base64.b64encode(stream.getvalue()).decode("ascii")
        except Exception as exc:
            logger.warning("Local speech unavailable (%s)", type(exc).__name__)
            return None


def reading_parts(text: str, limit: int = 440) -> list[str]:
    """Prepare one clean transcript before splitting code, URLs or emphasis."""
    clean = spoken_text(text)
    parts = []
    while len(clean) > limit:
        head = clean[:limit]
        stops = list(re.finditer(r"[.!?。！？](?:\s+|(?<=[。！？]))", head))
        cut = stops[-1].end() if stops else head.rfind(" ")
        if cut <= limit // 3:
            cut = limit
        parts.append(clean[:cut].rstrip())
        clean = clean[cut:].lstrip()
    if clean:
        parts.append(clean)
    return parts


async def tts_packet(engine, text: str):
    if not engine.enabled:
        return None
    if getattr(engine, "engine", None) == "puff":
        # The desktop uses Voice Studio's exact waveform renderer. Send just
        # the phrase and the voice choice, including any character pack override.
        phrase = spoken_text(text)[:240]
        if not phrase:
            return None
        return {"type": "tts_audio", "puff": {"text": phrase, "male": engine.voice == "M4"}}
    audio = await engine.generate(text)
    return {"type": "tts_audio", "audio": audio} if audio else None


class SpeechQueue:
    """Overlap token generation and ordered sentence synthesis for tagged turns."""

    def __init__(self, engine, send, turn):
        self.engine = engine
        self.send = send
        self.turn = turn
        self.parts = asyncio.Queue()
        self.worker = None
        self.offset = 0
        self.sentences = 0
        self.puff_sent = False

    def feed(self, reply):
        # Keep code blocks together for spoken_text. Limit requests for long,
        # punctuation-heavy answers, speaking the remainder as one segment.
        if (not self.engine.enabled or self.sentences >= 7
                or getattr(self.engine, "engine", None) == "puff"):
            return
        rest = reply[self.offset:]
        start = 0
        for match in re.finditer(r'[.!?。！？]+["”\']*(?=\s|$)', rest):
            sentence = rest[start:match.end()]
            if "\x60\x60\x60" in sentence:
                return
            if re.search(r"(?i)(?:\b(?:dr|mr|mrs|ms|prof|e\.g|i\.e|[a-z])|\d)\.$", sentence):
                continue
            if not self.worker:
                self.worker = asyncio.create_task(self._run())
            self.parts.put_nowait(sentence.strip())
            self.sentences += 1
            self.offset += match.end() - start
            start = match.end()
            if self.sentences >= 7:
                break

    async def _run(self):
        while True:
            part = await self.parts.get()
            if part is None:
                return True
            if getattr(self.engine, "cloud", False):
                async for packet in self.engine.stream(part):
                    await self._send(packet)
            else:
                for segment in reading_parts(part, 180):
                    packet = await asyncio.wait_for(tts_packet(self.engine, segment), self._timeout())
                    if not packet:
                        return False
                    await self._send(packet)

    def _timeout(self):
        return 120 if getattr(self.engine, "engine", None) == "qwen" else 45

    async def _send(self, packet):
        if self.turn:
            packet.update(voice_turn=self.turn, segment=True)
        await self.send(packet)

    async def finish(self, reply):
        if not self.engine.enabled:
            return False
        if getattr(self.engine, "engine", None) == "puff":
            # One short utterance for the whole message, regardless of token boundaries.
            if self.puff_sent:
                return True
            packet = await tts_packet(self.engine, reply)
            if packet:
                self.puff_sent = True
                await self._send(packet)
            return bool(packet)
        rest = reply[self.offset:].strip()
        if rest:
            self.parts.put_nowait(rest)
        self.parts.put_nowait(None)
        try:
            return await asyncio.wait_for(self.worker or self._run(), timeout=self._timeout())
        except Exception as exc:
            logger.warning("Speech unavailable (%s)", type(exc).__name__)
            return False

    async def close(self):
        if self.worker:
            self.worker.cancel()
            await asyncio.gather(self.worker, return_exceptions=True)
