"""Isolated tests for the local VOICEVOX-compatible adapter."""
import asyncio
import base64
import io
import json
import struct
import wave

import pytest

import local_voice


def _wav(frames=320, rate=16000):
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(rate)
        writer.writeframes(struct.pack("<" + "h" * frames, *([1000] * frames)))
    return buffer.getvalue()


class FakeResponse:
    def __init__(self, status, body, headers=None):
        self.status = status
        self.body = body
        self.headers = headers or {}
        self.offset = 0
        self.closed = False

    def read(self, size=-1):
        if self.offset >= len(self.body):
            return b""
        end = len(self.body) if size < 0 else self.offset + size
        chunk = self.body[self.offset:end]
        self.offset = end
        return chunk

    def getheader(self, name):
        return self.headers.get(name)

    def close(self):
        self.closed = True


class FakeConnection:
    calls = []
    responses = []

    def __init__(self, host, port, timeout=None):
        self.host = host
        self.port = port
        self.timeout = timeout
        self.closed = False
        self.last = None

    def request(self, method, path, body=None, headers=None):
        self.last = (method, path, body, headers)
        FakeConnection.calls.append((self.host, self.port, method, path, body, headers))

    def getresponse(self):
        return FakeConnection.responses.pop(0)

    def close(self):
        self.closed = True


@pytest.fixture(autouse=True)
def isolated_http(monkeypatch):
    FakeConnection.calls = []
    FakeConnection.responses = []
    monkeypatch.setattr(local_voice, "_NoRedirect", FakeConnection)
    yield
    FakeConnection.calls = []
    FakeConnection.responses = []


def test_voicevox_synthesis_sets_speed_and_returns_wav(monkeypatch):
    query = json.dumps({"accent_phrases": [], "speedScale": 1.0}).encode()
    audio = _wav()
    FakeConnection.responses = [
        FakeResponse(200, query),
        FakeResponse(200, audio),
    ]
    result = asyncio.run(local_voice.synthesize("voicevox", 3, "hello there", 1.25))
    assert base64.b64decode(result) == audio
    assert FakeConnection.calls[0][0] == "127.0.0.1"
    assert FakeConnection.calls[0][1] == 50021
    assert FakeConnection.calls[0][2] == "POST"
    assert FakeConnection.calls[0][3].startswith("/audio_query?speaker=3&text=")
    assert FakeConnection.calls[1][1] == 50021
    assert FakeConnection.calls[1][3] == "/synthesis?speaker=3"
    sent = json.loads(FakeConnection.calls[1][4])
    assert sent["speedScale"] == 1.25


def test_aivis_uses_10101():
    FakeConnection.responses = [
        FakeResponse(200, b'{"speedScale":1}'),
        FakeResponse(200, _wav()),
    ]
    asyncio.run(local_voice.synthesize("aivis", 0, "hi", 1.0))
    assert {call[1] for call in FakeConnection.calls} == {10101}


def test_rejects_unknown_engine_before_network():
    with pytest.raises(local_voice.LocalVoiceError):
        asyncio.run(local_voice.synthesize("other", 0, "hi", 1.0))
    assert FakeConnection.calls == []


def test_rejects_bad_inputs_before_network():
    for engine, speaker, text, speed in [
        ("voicevox", -1, "hi", 1.0),
        ("voicevox", True, "hi", 1.0),
        ("voicevox", 0, "", 1.0),
        ("voicevox", 0, "x" * 2001, 1.0),
        ("voicevox", 0, "hi", float("nan")),
        ("voicevox", 0, "hi", 0),
        ("voicevox", 0, "hi", 9),
    ]:
        with pytest.raises(local_voice.LocalVoiceError):
            asyncio.run(local_voice.synthesize(engine, speaker, text, speed))
    assert FakeConnection.calls == []


def test_rejects_redirects_without_following():
    FakeConnection.responses = [
        FakeResponse(302, b"", {"Location": "http://example.invalid/"}),
    ]
    with pytest.raises(local_voice.LocalVoiceError) as exc:
        asyncio.run(local_voice.synthesize("voicevox", 0, "secret", 1.0))
    assert "secret" not in str(exc.value)
    assert "http" not in str(exc.value)
    assert len(FakeConnection.calls) == 1


def test_rejects_non_200_without_leaking_input():
    FakeConnection.responses = [FakeResponse(500, b"secret body")]
    with pytest.raises(local_voice.LocalVoiceError) as exc:
        asyncio.run(local_voice.synthesize("voicevox", 0, "secret words", 1.0))
    message = str(exc.value)
    assert "secret" not in message
    assert "50021" not in message


def test_rejects_oversized_response():
    FakeConnection.responses = [
        FakeResponse(200, b"x" * (local_voice._RESPONSE_LIMIT + 1)),
    ]
    with pytest.raises(local_voice.LocalVoiceError):
        asyncio.run(local_voice.synthesize("voicevox", 0, "hi", 1.0))


def test_rejects_invalid_wav():
    for audio in (b"not a wave", _wav()[:-10], b"RIFF" + b"\0" * 56):
        FakeConnection.responses = [
            FakeResponse(200, b'{"speedScale":1}'),
            FakeResponse(200, audio),
        ]
        with pytest.raises(local_voice.LocalVoiceError):
            asyncio.run(local_voice.synthesize("voicevox", 0, "hi", 1.0))


def test_connection_failure_is_generic(monkeypatch):
    class Failing(FakeConnection):
        def request(self, *args, **kwargs):
            raise OSError("http://127.0.0.1:50021 secret")

    monkeypatch.setattr(local_voice, "_NoRedirect", Failing)
    with pytest.raises(local_voice.LocalVoiceError) as exc:
        asyncio.run(local_voice.synthesize("voicevox", 0, "secret", 1.0))
    assert "secret" not in str(exc.value)
    assert "50021" not in str(exc.value)

def test_lists_installed_speaking_styles_without_upload():
    body = [{"name":"Kiri","styles":[{"name":"Bright","id":0},{"name":"Duplicate","id":0},
            {"id":4,"name":"Song","type":"sing"},{"id":True,"name":"invalid"}]},
            {"name":"Ena","styles":[{"name":"Calm","id":888753760,"type":"talk"}]}, None]
    FakeConnection.responses = [FakeResponse(200, json.dumps(body).encode())]
    assert asyncio.run(local_voice.list_speakers("aivis")) == [
        {"name":"Kiri · Bright","id":0},{"name":"Ena · Calm","id":888753760}]
    assert FakeConnection.calls == [("127.0.0.1",10101,"GET","/speakers",None,{})]


def test_speaker_list_rejects_invalid_response():
    for status, data in [(302,b"[]"),(500,b"server"),(200,b"{}"),(200,b"bad")]:
        FakeConnection.responses = [FakeResponse(status,data)]
        with pytest.raises(local_voice.LocalVoiceError):
            asyncio.run(local_voice.list_speakers("voicevox"))
    count = len(FakeConnection.calls)
    with pytest.raises(local_voice.LocalVoiceError):
        asyncio.run(local_voice.list_speakers("other"))
    assert len(FakeConnection.calls) == count
