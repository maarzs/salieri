"""Check an extracted release against a local OpenAI-compatible test server."""
import asyncio
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from aiohttp import web
from websockets.asyncio.client import connect


async def mock_api(request):
    assert request.headers["Authorization"] == "Bearer test-only-1234"
    if request.path == "/v1/models":
        return web.json_response({"object": "list", "data": [{"id": "local-test", "object": "model"}]})
    payload = await request.json()
    assert payload["model"] == "local-test"
    return web.json_response({
        "id": "response", "object": "chat.completion", "created": 1, "model": "local-test",
        "choices": [{"index": 0, "message": {"role": "assistant", "content": "OK"}, "finish_reason": "stop"}],
    })


async def verify(root, profile, base_url):
    backend = root / "backend"
    env = {k: v for k, v in os.environ.items() if not k.startswith(("SALIERI_", "OPENAI_", "OLLAMA_"))}
    env.update(APPDATA=profile, HF_HUB_OFFLINE="1", NO_PROXY="localhost,127.0.0.1")
    args = [backend / "python/python.exe", "-B", "server.py", "--port", "19876"]
    # Load the bundled detector and run inference only on synthetic silence.
    voice_check = """
import sys
sys.path.insert(0, "py_modules")
import stt
assert stt.HAS_PYAUDIO and stt.HAS_WHISPER
import numpy as np
from faster_whisper.vad import get_speech_timestamps
assert not get_speech_timestamps(np.zeros(16000, dtype=np.float32))
print("PASS: packaged voice imports and silence detection")
"""
    subprocess.run([args[0], "-B", "-c", voice_check], cwd=backend, env=env,
                   check=True, timeout=60)
    proc = subprocess.Popen(args, cwd=backend, env=env)
    try:
        for _ in range(180):
            assert proc.poll() is None, "Embedded Python exited during startup"
            try:
                ws = await connect("ws://127.0.0.1:19876", origin="http://tauri.localhost")
                break
            except OSError:
                await asyncio.sleep(0.25)
        else:
            raise RuntimeError("Timed out starting backend")

        async def exchange(kind, expected, **payload):
            await ws.send(json.dumps({"type": kind, **payload}))
            while True:
                raw = await asyncio.wait_for(ws.recv(), timeout=75)
                assert "test-only-1234" not in raw
                frame = json.loads(raw)
                assert frame["type"] != "error", frame
                if frame["type"] == expected:
                    return frame

        assert (await exchange("handshake", "handshake_ack", protocol_version=1))["protocol_version"] == 1
        assert (await exchange("get_settings", "settings"))["settings"]["first_run"]
        patch = dict(provider="openai", model="local-test", api_key="test-only-1234", base_url=base_url, tts_enabled=False)
        assert (await exchange("list_models", "models", settings=patch))["models"] == ["local-test"]
        assert (await exchange("test_connection", "test_result", settings=patch))["ok"]
        assert not (await exchange("get_settings", "settings"))["settings"]["api_key_set"]
        saved = await exchange("update_settings", "settings", settings=patch)
        assert saved["saved"] and saved["settings"]["api_key_set"]
        config = (Path(profile) / "Salieri/settings.json").read_text()
        assert "test-only-1234" not in config and "api_key_dpapi" in config
        assert (await exchange("chat", "chat_response", content="Hello"))["content"] == "OK"
        assert (await exchange("load_history", "history"))["history"][0]["user_message"] == "Hello"
        await exchange("chat", "reminder_set", content="Remind me in 10 minutes to stretch")
        assert len((await exchange("list_reminders", "reminders_list"))["reminders"]) == 1
        assert (await exchange("voice_call_start", "status"))["status"] == "connected"
        assert (await exchange("voice_call_end", "status"))["status"] == "idle"
        await ws.close()
        print("PASS: handshake, first run, preview, key storage, chat, history, reminders")
    finally:
        proc.terminate()
        proc.wait(timeout=10)


async def main():
    app = web.Application()
    app.router.add_get("/v1/models", mock_api)
    app.router.add_post("/v1/chat/completions", mock_api)
    runner = web.AppRunner(app)
    await runner.setup()
    try:
        await web.TCPSite(runner, "127.0.0.1", 0).start()
        with tempfile.TemporaryDirectory() as profile:
            await verify(Path(sys.argv[1]).resolve(), profile, f"http://127.0.0.1:{runner.addresses[0][1]}/v1")
    finally:
        await runner.cleanup()


if __name__ == "__main__":
    asyncio.run(main())
