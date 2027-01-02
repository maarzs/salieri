"""Connection-scoped voice previews. No history, chat, or LLM calls."""
import asyncio
from contextlib import asynccontextmanager
import logging

from stt import MicrophoneError, STTEngine
from local_voice import list_speakers
from tts import TTSEngine, tts_packet
from voice_models import MODELS, inventory, ensure_model, progress

log = logging.getLogger("salieri.voice")


class VoiceTools:
    def __init__(self, backend):
        self.backend = backend
        self.tasks = {}

    async def send(self, ws, action, **payload):
        await self.backend.send_json(ws, dict(type="voice_tools", action=action, **payload))

    async def close(self):
        for task in self.tasks.values():
            task.cancel()
        await asyncio.gather(*self.tasks.values(), return_exceptions=True)

    async def handle(self, ws, data):
        action = data.get("action")
        if action in ("stop_test", "stop_preview"):
            task = self.tasks.get(action[5:])
            if task and not task.done():
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)
            return
        if action not in ("test", "preview", "download", "inventory", "speakers", "enhanced_status", "enhanced_install"):
            return
        if action in self.tasks and not self.tasks[action].done():
            if action != "speakers":
                return
            self.tasks[action].cancel()
        self.tasks[action] = asyncio.create_task(self.run(ws, action, data))

    async def run(self, ws, action, data):
        try:
            if action in ("enhanced_status", "enhanced_install"):
                from enhanced_voice import installed, install
                if action == "enhanced_install":
                    if self.backend.settings.get("local_only") or data.get("confirmed") is not True:
                        await self.send(ws, action, error="Confirm the download with Local Only off.")
                        return
                    async def report(content):
                        await self.send(ws, action, busy=True, ready=False, content=content)
                    await install(report)
                ready = installed()
                task = self.tasks.get("enhanced_install")
                busy = action == "enhanced_status" and bool(task and not task.done())
                await self.send(ws, action, ready=ready, busy=busy,
                                content="Installing…" if busy else "Ready offline" if ready else "Not installed")
            elif action == "test":
                if self.backend.voice_busy:
                    raise RuntimeError("Finish the current recording first.")
                await self.test(ws, data)
            elif action == "speakers":
                engine = data.get("tts_engine")
                await self.send(ws, action, speakers=await list_speakers(engine), request=data.get("request"))
            elif action == "preview":
                engine = TTSEngine()
                engine.set_voice(data.get("tts_voice"), data.get("tts_rate"))
                engine.language = "id" if data.get("tts_language") == "id" else "en"
                engine.engine = data.get("tts_engine", "bundled")
                engine.speaker = data.get("tts_speaker", 1)
                engine.set_enabled(True)
                if engine.voice == "M4":
                    text = ("Siap, Master! Kita mulai, ya?" if engine.language == "id"
                            else "Ready, Master! Let's do this together!")
                else:
                    text = ("Hore! Kamu kembali! Mau mulai dari mana hari ini?"
                            if engine.language == "id" else "Hey! You're back! I saved you a seat. What's first?")
                if engine.engine == "elevenlabs":
                    settings = self.backend.settings
                    if settings.get("local_only"):
                        await self.send(ws, action, error="Local Only blocks ElevenLabs previews.")
                        return
                    fields = ("eleven_female", "eleven_male", "eleven_model", "eleven_key")
                    config = settings.preview({k: data[k] for k in fields if k in data}).effective()
                    engine.configure_output(config)
                    if not engine.cloud:
                        await self.send(ws, action, error="Enter the ElevenLabs key and this character’s voice ID.")
                        return
                if engine.engine == "qwen" and engine.language == "en":
                    from enhanced_voice import installed
                    if not installed():
                        await self.send(ws, action, error="Install the enhanced voice before previewing it.")
                        return
                if engine.engine in ("voicevox", "aivis"):
                    text = "こんにちは。今日も一緒に頑張りましょう。"
                if engine.engine == "puff":
                    text = "Oh, you're back! Missed me?"
                packet = await asyncio.wait_for(tts_packet(engine, text), 120 if engine.engine == "qwen" else 45)
                if not packet:
                    raise RuntimeError("Cannot play the selected voice. Check your speech engine.")
                packet.pop("type", None)
                await self.send(ws, action, **packet)
            else:
                if action == "download":
                    size = data["stt_model"]
                    if size not in MODELS:
                        raise ValueError()
                    async with self.watch(self.show_progress(ws, size)):
                        await asyncio.to_thread(ensure_model, size)
                await self.send(ws, "inventory", models=await asyncio.to_thread(inventory))
        except MicrophoneError as exc:
            await self.send(ws, action, error=str(exc))
        except Exception as exc:
            log.warning("Voice %s failed: %s", action, type(exc).__name__)
            message = {"download": "Download failed. Check your connection and disk space, then retry.",
                       "inventory": "Cannot read the Whisper cache.",
                       "test": "Cannot test microphone. Check the input device and permissions.",
                       "speakers": "Cannot load voices. Start the engine or enter a style ID manually.",
                       "enhanced_status": "Cannot check the local voice files.",
                       "enhanced_install": "Install failed. Check Python 3.10–3.12, storage and network, then retry.",
                       "preview": "Preview failed. Check the selected voice and engine."}[action]
            await self.send(ws, action, error=message, request=data.get("request"))

    async def test(self, ws, data):
        # Open and release on the same worker lifecycle even when the UI closes.
        engine = STTEngine()
        engine.configure(data)
        engine.mic_input = data.get("mic_input", "")
        opening = asyncio.create_task(asyncio.to_thread(engine.start_listening))
        try:
            await asyncio.shield(opening)
            peak = 0.
            for _ in range(60):
                level = round(engine.level, 3)
                if not engine.recording:
                    raise RuntimeError("Input disconnected")
                peak = max(peak, level)
                await self.send(ws, "meter", level=level)
                await asyncio.sleep(.1)
        finally:
            await asyncio.gather(opening, return_exceptions=True)
            await asyncio.to_thread(engine.cleanup)
        await self.send(ws, "test", peak=peak)

    @asynccontextmanager
    async def watch(self, coro):
        task = asyncio.create_task(coro)
        try:
            yield
        finally:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

    def live(self, ws):
        return self.watch(self.partials(ws))

    def loading(self, ws):
        return self.watch(self.show_progress(ws))

    async def partials(self, ws):
        while True:
            await asyncio.sleep(1.7)
            text = await self.backend.stt.partial()
            if text:
                await self.send(ws, "partial", content=text)

    async def show_progress(self, ws, size=None):
        engine = self.backend.stt
        while True:
            if size:
                done, total = progress(size)
                await self.send(ws, "download", model=size, done=done, total=total)
            else:
                status = engine.model_status
                if status:
                    done, total = progress(engine.model_size)
                    if total:
                        status += f" {min(100, done * 100 // total)}%"
                    await self.send(ws, "loading", content=status)
            await asyncio.sleep(.4)
