"""Opt-in ElevenLabs stream. Only spoken text goes to the fixed TTS endpoint."""
import base64
import io
import json
import math
import re
import wave

RATE = 24000
MAX_AUDIO = RATE * 2 * 180


def _shape(char):
    char = char.casefold()
    if not char.isalpha() or char in "bmp":
        return "closed"
    if char in "ouw":
        return "round"
    if char in "eiy":
        return "wide"
    return "open"


def _alignment(obj, offset):
    if not isinstance(obj, dict):
        return []
    chars = obj.get("characters")
    starts = obj.get("character_start_times_seconds")
    ends = obj.get("character_end_times_seconds")
    if not all(isinstance(x, list) for x in (chars, starts, ends)):
        return []
    result = []
    for char, start, end in zip(chars, starts, ends):
        if (isinstance(char, str) and len(char) == 1 and isinstance(start, (int, float))
                and isinstance(end, (int, float)) and 0 <= start < end <= 180):
            result.append((offset + round(start*1000), offset + round(end*1000), _shape(char)))
    return result


def _packet(pcm, cues):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(RATE)
        wav.writeframes(pcm)
    return {"type": "tts_audio", "audio": base64.b64encode(buf.getvalue()).decode("ascii"),
            "timings": cues}


async def _packets(lines):
    pending = bytearray()
    cues = []
    total = 0
    target = RATE  # start playback after half a second, then use longer packets
    async for line in lines:
        if len(line) > 4_000_000:
            raise ValueError("Oversized speech frame")
        if not line.strip():
            continue
        frame = json.loads(line)
        pcm = base64.b64decode(frame["audio_base64"], validate=True)
        total += len(pcm)
        if total > MAX_AUDIO or len(pcm) % 2:
            raise ValueError("Invalid PCM stream")
        if not pcm:
            continue
        cues.extend(_alignment(frame.get("alignment") or frame.get("normalized_alignment"),
                               round(len(pending)*500/RATE)))
        pending.extend(pcm)
        if len(pending) >= target:
            yield _packet(pending, cues)
            pending.clear()
            cues = []
            target = 3 * RATE
    if pending:
        yield _packet(pending, cues)
    if not total:
        raise ValueError("Empty speech stream")


async def stream_speech(text, voice_id, api_key, model, speed):
    if (not isinstance(voice_id, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{5,80}", voice_id)
            or not isinstance(api_key, str) or not re.fullmatch(r"[!-~]{1,256}", api_key)
            or model not in ("eleven_flash_v2_5", "eleven_v3")
            or not text.strip() or len(text) > 5000 or not math.isfinite(speed)):
        raise ValueError("Check the ElevenLabs voice ID and key.")
    import aiohttp
    url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/stream/with-timestamps"
    payload = {"text": text, "model_id": model,
               "voice_settings": {"speed": max(.7, min(1.2, speed))}}
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=40, sock_connect=8),
                                         read_bufsize=2_000_000, trust_env=False) as client:
            async with client.post(url, json=payload, params={"output_format":"pcm_24000"},
                                   headers={"xi-api-key":api_key}, allow_redirects=False) as response:
                if response.status != 200:
                    raise RuntimeError("Speech request rejected")
                async for packet in _packets(response.content):
                    yield packet
    except Exception:
        raise RuntimeError("ElevenLabs speech unavailable. Check voice, key and quota.") from None
