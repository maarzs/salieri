"""
TTS Engine - Text-to-Speech using Edge TTS (free, natural voices).

Uses Microsoft Edge's online TTS service.
Set SALIERI_TTS_ENABLED=false to disable TTS entirely.
"""

import asyncio
import base64
import logging
import re
import os


logger = logging.getLogger("salieri.tts")

try:
    import edge_tts
    HAS_EDGE_TTS = True
except ImportError:
    HAS_EDGE_TTS = False
    logger.warning("edge-tts not installed, TTS will be limited")


def spoken_text(text: str) -> str:
    """Avoid reading markup, long URLs and literal code aloud."""
    text = re.sub(r'\x60{3}[\s\S]*?(?:\x60{3}|$)', 'See the code in chat.', text)
    text = re.sub(r'!?\[([^\]]+)\]\(https?://[^)]+\)', r'\1', text)
    text = re.sub(r'https?://\S+', 'the link in chat', text)
    text = re.sub(r'(?m)^\s*(?:#{1,6}|[-*>])\s+', '', text)
    text = re.sub(r'(\*{1,2}|__|\x60)([^\n]+?)\1', r'\2', text)
    return re.sub(r'\s+', ' ', text).strip()


class TTSEngine:
    """Text-to-speech engine for Edge TTS."""

    def __init__(self):
        self.engine = "edge"
        self.voice = os.getenv("SALIERI_TTS_VOICE", "en-US-AriaNeural")
        self.rate = os.getenv("SALIERI_TTS_RATE", "+10%")
        self.pitch = os.getenv("SALIERI_TTS_PITCH", "+0Hz")

        tts_disabled = os.getenv("SALIERI_TTS_ENABLED", "true").lower() in ("false", "0", "no")
        self.enabled = HAS_EDGE_TTS and not tts_disabled
        if tts_disabled:
            logger.info("TTS disabled via SALIERI_TTS_ENABLED=false")
        elif not self.enabled:
            logger.warning("TTS disabled: edge-tts not installed")

    def set_enabled(self, enabled: bool) -> bool:
        """Local speech is synthesized by the desktop, without Edge TTS."""
        self.enabled = bool(enabled) and (self.engine == "local" or HAS_EDGE_TTS)
        if enabled and not self.enabled:
            logger.warning("TTS requested but edge-tts is not installed")
        return self.enabled

    def set_voice(self, voice: str = "", rate: str = "") -> None:
        """Apply voice/rate overrides from the Settings panel at runtime.

        Empty values leave the current setting untouched, so callers can pass
        the raw effective-settings dict unconditionally.
        """
        if voice and voice.strip():
            self.voice = voice.strip()
        if rate and rate.strip():
            self.rate = rate.strip()

    async def generate(self, text: str) -> str | None:
        """Generate speech audio and return as base64-encoded audio."""
        if not self.enabled or self.engine == "local" or not text.strip():
            return None

        try:
            return await self._edge_tts(spoken_text(text))
        except Exception as e:
            logger.error(f"Edge TTS failed: {e}")
            return None

    async def _edge_tts(self, text: str) -> str | None:
        """Generate speech using Edge TTS."""
        communicate = edge_tts.Communicate(
            text=text,
            voice=self.voice,
            rate=self.rate,
            pitch=self.pitch,
        )

        audio_data = bytearray()
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                audio_data.extend(chunk["data"])

        if not audio_data:
            return None

        return base64.b64encode(bytes(audio_data)).decode("utf-8")

    async def generate_to_file(self, text: str, output_path: str) -> bool:
        """Generate speech and save to a file."""
        if not self.enabled or self.engine == "local":
            return False

        try:
            communicate = edge_tts.Communicate(
                text=text,
                voice=self.voice,
                rate=self.rate,
                pitch=self.pitch,
            )
            await communicate.save(output_path)
            return True
        except Exception as e:
            logger.error(f"TTS file generation failed: {e}")
            return False


def _number(value, unit):
    try:
        return int(value.removesuffix(unit))
    except (AttributeError, ValueError):
        return 0


async def tts_packet(engine, text: str):
    """One desktop audio frame. Local mode never contacts an online voice."""
    if not engine.enabled:
        return None
    if getattr(engine, "engine", "edge") == "local":
        clean = spoken_text(text)
        if not clean:
            return None
        return {"type": "tts_audio", "local_speech": {
            "text": clean, "lang": "-".join(engine.voice.split("-")[:2]),
            "rate": max(.5, min(2, 1 + _number(engine.rate, "%") / 100)),
            "pitch": max(.5, min(1.5, 1 + _number(engine.pitch, "Hz") / 100)),
        }}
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
