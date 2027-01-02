"""Check an extracted release against a local OpenAI-compatible test server."""
import asyncio
import base64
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
    if payload.get("stream"):
        if payload["messages"][-1]["content"] == "Hello":
            assert "Juniper" in payload["messages"][0]["content"]
            assert "never send" not in json.dumps(payload)
        user = payload["messages"][-1]["content"]
        if isinstance(user, list):
            assert user[0]["text"] == "Describe" and user[1]["image_url"]["url"].startswith("data:image/jpeg;base64,")
        else:
            assert user == "Hello"
        chunk = {"id":"s", "object":"chat.completion.chunk", "created":1,"model":"local-test",
                 "choices":[{"index":0,"delta":{"content":"Picture" if isinstance(user, list) else "OK"},"finish_reason":"stop"}]}
        usage = {"choices": [], "usage": {"prompt_tokens": 37, "completion_tokens": 2, "total_tokens": 39}}
        return web.Response(content_type="text/event-stream",
                            text="data: " + json.dumps(chunk) + "\n\ndata: " + json.dumps(usage) + "\n\ndata: [DONE]\n\n")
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
import voice_models
assert stt.HAS_PYAUDIO and stt.HAS_WHISPER
assert set(voice_models.inventory()) == set(voice_models.MODELS)
assert not {"pyaudio", "faster_whisper", "numpy", "onnxruntime", "supertonic"} & sys.modules.keys()
assert stt._get_pyaudio() and stt._get_whisper()
from faster_whisper.utils import _MODELS
assert all(_MODELS[size] == repo for size, repo in voice_models._REPOS.items())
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

        handshake = await exchange("handshake", "handshake_ack", protocol_version=1)
        assert handshake["protocol_version"] == 1
        manifest = json.loads((Path(__file__).resolve().parents[1] / "package.json").read_text())
        assert handshake["server_version"] == manifest["version"]
        assert (await exchange("get_settings", "settings"))["settings"]["first_run"]
        inputs = (await exchange("list_microphones", "microphones"))["inputs"]
        assert isinstance(inputs, list)
        voice = dict(mic_input=inputs[0] if inputs else "", stt_model="large-v3-turbo", stt_language="id")
        patch = dict(provider="openai", model="local-test", api_key="test-only-1234", base_url=base_url, tts_enabled=False, **voice)
        listing = await exchange("list_models", "models", settings=patch)
        assert listing["models"] == ["local-test"], listing.get("message") or "Unexpected mock model list"
        assert (await exchange("test_connection", "test_result", settings=patch))["ok"]
        assert not (await exchange("get_settings", "settings"))["settings"]["api_key_set"]
        saved = await exchange("update_settings", "settings", settings=patch)
        assert voice.items() <= saved["settings"].items()
        default = saved["settings"]["builtin_cards"]["female"]
        custom = dict(default, name="Juniper", personality="Warm and curious.", creator_notes="never send")
        preview = await exchange("preview_card","card_preview",card=custom)
        assert preview["chat_tokens"] <= 165 and "never send" not in preview["prompt"]
        activated = await exchange("update_settings","settings",settings={"card_library":{"active":0,"cards":[custom]}})
        assert activated["settings"]["card_library"]["cards"][0]["name"] == "Juniper"
        print("PASS: local character preview and card activation")
        assert saved["saved"] and saved["settings"]["api_key_set"]
        config = (Path(profile) / "Salieri/settings.json").read_text()
        assert "test-only-1234" not in config and "api_key_dpapi" in config
        assert (await exchange("chat", "chat_response", content="Hello"))["content"] == "OK"
        usage = (await exchange("get_usage", "usage"))["usage"]["last"]
        assert usage["reported"] and 0 < usage["parts"]["character"] <= 165
        assert usage["parts"]["history"] == 0
        assert (await exchange("load_history", "history"))["history"][0]["user_message"] == "Hello"
        await exchange("update_settings", "settings", settings=dict(profile_name="Device", provider="ollama",
                       api_key=None, base_url="", model="local", tts_language="en", theme="paper"))
        config = (Path(profile) / "Salieri/settings.json").read_text()
        assert "test-only-1234" not in config and "api_key_dpapi" in config
        restored = (await exchange("update_settings", "settings", settings={"switch_profile":"Default"}))["settings"]
        assert restored["api_key_set"] and restored["theme"] == "paper" and restored["model"] == "local-test"
        assert restored["usage"]["requests"] == 2
        assert restored["usage"]["reported"] == 1, restored["usage"]
        inventory = await exchange("voice_tools","voice_tools",action="inventory")
        assert "small" in inventory["models"]
        read = await exchange("read_aloud", "tts_audio", content="Local preview")
        def is_wav(frame):
            raw = base64.b64decode(frame["audio"])
            return raw[:4] == b"RIFF" and raw[8:12] == b"WAVE" and len(raw) > 10000
        assert is_wav(read)
        assert {p.stem for p in (backend / "speech_model/voice_styles").glob("*.json")} == {"F4", "M4"}
        for style in ("F4", "M4"):
            preview = await exchange("voice_tools", "voice_tools", action="preview", tts_voice=style)
            assert is_wav(preview)
        added = await exchange("save_memory","memories",content="Keep this note")
        fact_id = added["memories"][0]["id"]
        assert (await exchange("save_memory","memories",id_memory=fact_id,content="Revised note"))["memories"][0]["content"] == "Revised note"
        assert (await exchange("delete_memory","memories",id_memory=fact_id))["memories"] == []
        assert (await exchange("suggest_memory","memory_draft"))["content"] == "OK"
        image = "data:image/jpeg;base64,/9j/2Q=="
        assert (await exchange("chat","chat_response",content="Describe",image=image))["content"] == "Picture"
        assert image not in json.dumps(await exchange("load_history","history"))
        before = (await exchange("get_usage","usage"))["usage"]["requests"]
        timer = await exchange("chat","reminder_set",content="run a 1 second timer")
        assert timer["kind"] == "timer"
        fired = await asyncio.wait_for(exchange("ping","reminder_fired"), timeout=4)
        assert fired["reminder"]["id"] == timer["id"]
        assert before == (await exchange("get_usage","usage"))["usage"]["requests"]
        await exchange("chat", "reminder_set", content="Remind me in 10 minutes to stretch")
        assert len((await exchange("list_reminders", "reminders_list"))["reminders"]) == 1
        plan = await exchange("organizer", "organizer", action="add_task", title="Check tea", id="msg-9")
        task, = plan["board"]["tasks"]
        assert (await exchange("organizer", "organizer", action="toggle_task", item_id=task["id"]))["completed"] == "Check tea"
        assert (await exchange("chat", "chat_response", content="start a timer"))["source"] == "local"
        await exchange("chat","chat_response",content="30 seconds")
        await exchange("chat","chat_response",content="pause that timer")
        assert any(r["kind"]=="timer" and r["paused"] for r in (await exchange("list_reminders","reminders_list"))["reminders"])
        created = await exchange("chat_library","chat_library",action="create")
        assert created["active"] != 1
        assert not (await exchange("load_history","history"))["history"]
        assert (await exchange("chat_library","chat_library",action="search",query="Hello"))["matches"]
        current = created["active"]
        scoped = await exchange("chat_library", "chat_library", action="search", thread=current, query="Hello")
        assert scoped["matches"] == []
        renamed = await exchange("chat_library", "chat_library", action="rename", thread=1, title="Tea ☕")
        assert renamed["active"] == current
        assert any(row["id"] == 1 and row["title"] == "Tea ☕" and row["named"] for row in renamed["threads"])
        reset = await exchange("chat_library", "chat_library", action="rename", thread=1, title="")
        assert any(row["id"] == 1 and row["title"] == "Hello" for row in reset["threads"])
        print("PASS: scoped search and rename/reset without switching the active chat")
        assert before == (await exchange("get_usage","usage"))["usage"]["requests"]
        print("PASS: provider token counts, voice inventory, local narration, planner, timer follow-up and chat isolation")
        assert (await exchange("voice_call_start", "status"))["status"] == "connected"
        assert (await exchange("voice_call_end", "status"))["status"] == "idle"
        mode = await exchange("update_settings", "settings", settings={"local_only":True})
        assert mode["settings"]["local_only"]
        assert not (await exchange("test_connection","test_result"))["ok"]
        assert (await exchange("voice_tools","voice_tools",action="download",stt_model="base"))["error"]
        board = (await exchange("organizer","organizer",action="add_timer",title="Tea",seconds=80))["board"]
        assert any(r.get("label")=="Tea" for r in board["reminders"])
        assert "Tea" in (await exchange("chat","chat_response",content="Brief me."))["content"]
        assert before == (await exchange("get_usage","usage"))["usage"]["requests"]
        created = await exchange("organizer","organizer",id="msg-60",action="routine_add",title="Read",cadence="daily")
        routine, = created["board"]["routines"]
        assert routine["due"] and routine["week"] == [None]*6+[False]
        assert "Read" in (await exchange("chat","chat_response",content="Brief me"))["content"]
        assert (await exchange("chat","chat_response",content="selesai rutinitas Read"))["source"] == "local"
        checked, = (await exchange("organizer","organizer"))["board"]["routines"]
        assert checked["week"][-1] and checked["streak"] == 1
        undo = await exchange("organizer","organizer",action="routine_check",item_id=routine["id"],done=False)
        assert undo["board"]["routines"][0]["streak"] == 0
        assert before == (await exchange("get_usage","usage"))["usage"]["requests"]
        print("PASS: Local Only, quick timer, bilingual routines, check-ins, weekly history and briefing")
        await ws.close()
        print("PASS: handshake, first run, preview, key storage, profiles, usage, memory editing, images, chat, history, reminders")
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
