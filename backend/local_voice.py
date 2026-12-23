"""Bounded access to locally installed VOICEVOX-compatible speech engines.

The caller supplies only an allowlisted engine name. Hosts, ports, request
paths and error details stay inside this module.
"""
import asyncio
import base64
import http.client
import io
import json
import math
import struct
from urllib.parse import quote
import wave


_ALLOWED = {"voicevox": ("127.0.0.1", 50021), "aivis": ("127.0.0.1", 10101)}
_TEXT_LIMIT = 2000
_RESPONSE_LIMIT = 8 * 1024 * 1024
_TIMEOUT = 20.0
_MAX_WAV_SECONDS = 300


class LocalVoiceError(RuntimeError):
    """Generic failure without echoing user text or endpoint details."""


class _NoRedirect(http.client.HTTPConnection):
    pass


class _BoundedResponse:
    def __init__(self, response):
        self.response = response
        self.remaining = _RESPONSE_LIMIT

    def read_some(self):
        if self.remaining <= 0:
            raise LocalVoiceError("The local voice engine returned an invalid response.")
        chunk = self.response.read(min(65536, self.remaining))
        if chunk:
            self.remaining -= len(chunk)
        return chunk

    def close(self):
        try:
            self.response.close()
        except Exception:
            pass


def _validate_text(text):
    if not isinstance(text, str) or not text.strip() or len(text) > _TEXT_LIMIT:
        raise LocalVoiceError("The local voice engine received an invalid request.")
    return text


def _validate_speaker(speaker):
    if type(speaker) is not int or speaker < 0 or speaker > 2_147_483_647:
        raise LocalVoiceError("The local voice engine received an invalid request.")
    return speaker


def _validate_speed(speed):
    if isinstance(speed, bool) or not isinstance(speed, (int, float)):
        raise LocalVoiceError("The local voice engine received an invalid request.")
    value = float(speed)
    if not math.isfinite(value) or value < 0.25 or value > 4.0:
        raise LocalVoiceError("The local voice engine received an invalid request.")
    return value


def _engine(value):
    if not isinstance(value, str) or value not in _ALLOWED:
        raise LocalVoiceError("Unsupported local voice engine.")
    return _ALLOWED[value]


def _read_json(response):
    chunks = []
    total = 0
    while True:
        part = response.read_some()
        if not part:
            break
        total += len(part)
        if total > _RESPONSE_LIMIT:
            raise LocalVoiceError("The local voice engine returned an invalid response.")
        chunks.append(part)
    raw = b"".join(chunks)
    try:
        data = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, ValueError, TypeError) as exc:
        raise LocalVoiceError("The local voice engine returned an invalid response.") from exc
    if not isinstance(data, dict):
        raise LocalVoiceError("The local voice engine returned an invalid response.")
    return data


def _read_bytes(response):
    chunks = []
    total = 0
    while True:
        part = response.read_some()
        if not part:
            break
        total += len(part)
        if total > _RESPONSE_LIMIT:
            raise LocalVoiceError("The local voice engine returned an invalid response.")
        chunks.append(part)
    return b"".join(chunks)


def _request_once(host, port, method, path, body=None):
    connection = _NoRedirect(host, port, timeout=_TIMEOUT)
    try:
        headers = {}
        payload = None
        if body is not None:
            payload = json.dumps(body, ensure_ascii=False).encode("utf-8")
            headers["Content-Type"] = "application/json"
            headers["Content-Length"] = str(len(payload))
        connection.request(method, path, body=payload, headers=headers)
        response = connection.getresponse()
        wrapped = _BoundedResponse(response)
        try:
            status = response.status
            location = response.getheader("Location")
            if status in (301, 302, 303, 307, 308) or location is not None:
                raise LocalVoiceError("The local voice engine returned an invalid response.")
            return wrapped
        except Exception:
            wrapped.close()
            raise
    except LocalVoiceError:
        connection.close()
        raise
    except Exception as exc:
        connection.close()
        raise LocalVoiceError("The local voice engine is unavailable.") from exc


def _validate_wav(data):
    if not data or len(data) < 44:
        raise LocalVoiceError("The local voice engine returned invalid audio.")
    try:
        source = io.BytesIO(data)
        with wave.open(source, "rb") as reader:
            channels = reader.getnchannels()
            width = reader.getsampwidth()
            rate = reader.getframerate()
            frames = reader.getnframes()
            compression = reader.getcomptype()
            if compression != "NONE" or channels not in (1, 2):
                raise LocalVoiceError("The local voice engine returned invalid audio.")
            if width not in (1, 2, 3, 4) or rate < 8000 or rate > 192000:
                raise LocalVoiceError("The local voice engine returned invalid audio.")
            if frames <= 0 or frames / rate > _MAX_WAV_SECONDS:
                raise LocalVoiceError("The local voice engine returned invalid audio.")
            expected = frames * channels * width
            if expected <= 0 or expected > _RESPONSE_LIMIT - 44:
                raise LocalVoiceError("The local voice engine returned invalid audio.")
            raw_frames = reader.readframes(frames)
            if len(raw_frames) != expected:
                raise LocalVoiceError("The local voice engine returned invalid audio.")
            if reader.readframes(1):
                raise LocalVoiceError("The local voice engine returned invalid audio.")
    except LocalVoiceError:
        raise
    except Exception as exc:
        raise LocalVoiceError("The local voice engine returned invalid audio.") from exc
    if not data.startswith(b"RIFF") or data[8:12] != b"WAVE":
        raise LocalVoiceError("The local voice engine returned invalid audio.")
    return data


def _speakers_sync(host, port):
    response = _request_once(host, port, "GET", "/speakers")
    try:
        if response.response.status != 200:
            raise LocalVoiceError("Check the local speech engine.")
        speakers = json.loads(_read_bytes(response))
    finally:
        response.close()
    if not isinstance(speakers, list):
        raise LocalVoiceError("Unexpected speaker list.")
    styles = {}
    for person in speakers:
        if not isinstance(person, dict) or not isinstance(person.get("styles"), list):
            continue
        name = person.get("name")
        if not isinstance(name, str) or not name.strip():
            continue
        for style in person["styles"]:
            if not isinstance(style, dict) or style.get("type", "talk") != "talk":
                continue
            key, label = style.get("id"), style.get("name")
            if type(key) is not int or not 0 <= key <= 2_147_483_647 or not isinstance(label, str):
                continue
            display = " ".join(f"{name} · {label}".split())[:120]
            styles.setdefault(key, {"id": key, "name": display})
            if len(styles) >= 512:
                return list(styles.values())
    return list(styles.values())


async def list_speakers(engine):
    host, port = _engine(engine)
    try:
        return await asyncio.wait_for(asyncio.to_thread(_speakers_sync, host, port), 5)
    except Exception as exc:
        raise LocalVoiceError("Could not load local speakers.") from exc


def _synthesize_sync(host, port, speaker, text, speed):
    response = _request_once(
        host,
        port,
        "POST",
        f"/audio_query?speaker={speaker}&text={quote(text, safe='')}",
    )
    try:
        if response.response.status != 200:
            raise LocalVoiceError("The local voice engine rejected the request.")
        query = _read_json(response)
    finally:
        response.close()
    query["speedScale"] = speed
    response = _request_once(
        host,
        port,
        "POST",
        f"/synthesis?speaker={speaker}",
        query,
    )
    try:
        if response.response.status != 200:
            raise LocalVoiceError("The local voice engine rejected the request.")
        wav = _read_bytes(response)
    finally:
        response.close()
    return _validate_wav(wav)


async def synthesize(engine: str, speaker: int, text: str, speed: float) -> str:
    """Return base64-encoded WAV from an allowlisted local engine."""
    host, port = _engine(engine)
    safe_text = _validate_text(text)
    safe_speaker = _validate_speaker(speaker)
    safe_speed = _validate_speed(speed)
    try:
        wav = await asyncio.wait_for(
            asyncio.to_thread(_synthesize_sync, host, port, safe_speaker, safe_text, safe_speed),
            timeout=_TIMEOUT * 2,
        )
    except LocalVoiceError:
        raise
    except asyncio.TimeoutError as exc:
        raise LocalVoiceError("The local voice engine timed out.") from exc
    except Exception as exc:
        raise LocalVoiceError("The local voice engine is unavailable.") from exc
    return base64.b64encode(wav).decode("ascii")
