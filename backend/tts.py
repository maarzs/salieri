"""Local character speech. Model assets are installed at build time only."""
import asyncio
import base64
from functools import lru_cache
import io
import logging
import os
from pathlib import Path
import re
import textwrap
import threading
import wave

logger = logging.getLogger("salieri.tts")
MODEL_DIR = Path(__file__).resolve().parent / "speech_model"
_inference = threading.Lock()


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


def _render(text, voice, speed, language):
    import numpy as np

    # One session shared by chat, reminders, previews and calls.
    with _inference:
        synth = _load_synth()
        _, unsupported = synth.model.text_processor.validate_text(text)
        if unsupported:
            text = text.translate({ord(c): " " for c in unsupported}).strip()
        if not text:
            return b"", synth.sample_rate
        model_speed, pitch = _chibi_delivery(voice, speed)
        data, _ = synth.synthesize(text, _style(voice), lang=language, total_steps=6, speed=model_speed)
        data = _raise_pitch(data, pitch)
        return (np.clip(data, -1, 1) * 32767).astype("<i2").tobytes(), synth.sample_rate


class TTSEngine:
    def __init__(self):
        self.engine = "bundled"
        self.speaker = 1
        self.voice = "F4"
        self.rate = "-5%"
        self.language = "en"
        self.enabled = os.getenv("SALIERI_TTS_ENABLED", "true").lower() not in ("false", "0", "no")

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
        speed = max(.7, min(1.75, 1 + int(self.rate[:-1]) / 100))
        voice, language = self.voice, self.language
        try:
            if self.engine != "bundled":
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

    def feed(self, reply):
        # Keep code blocks together for spoken_text. Limit requests for long,
        # punctuation-heavy answers, speaking the remainder as one segment.
        if not self.turn or not self.engine.enabled or self.sentences >= 7:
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
            packet = await asyncio.wait_for(tts_packet(self.engine, part), timeout=30)
            if not packet:
                return False
            if self.turn:
                # The worker is a child task. Tag explicitly, even if the
                # WebSocket concurrently starts a different microphone turn.
                packet.update(voice_turn=self.turn, segment=True)
            await self.send(packet)

    async def finish(self, reply):
        if not self.engine.enabled:
            return False
        rest = reply[self.offset:].strip()
        if rest:
            self.parts.put_nowait(rest)
        self.parts.put_nowait(None)
        try:
            return await asyncio.wait_for(self.worker or self._run(), timeout=30)
        except Exception as exc:
            logger.warning("Speech unavailable (%s)", type(exc).__name__)
            return False

    async def close(self):
        if self.worker:
            self.worker.cancel()
            await asyncio.gather(self.worker, return_exceptions=True)
