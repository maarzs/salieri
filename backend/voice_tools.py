"""Connection-scoped voice previews. No history, chat, or LLM calls."""
import asyncio
from contextlib import asynccontextmanager
import logging

from stt import STTEngine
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
        if action == "stop_test":
            task = self.tasks.get("test")
            if task and not task.done():
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)
            return
        if action not in ("test", "preview", "download", "inventory"):
            return
        if action in self.tasks and not self.tasks[action].done():
            return
        self.tasks[action] = asyncio.create_task(self.run(ws, action, data))

    async def run(self, ws, action, data):
        try:
            if action == "test":
                if self.backend.voice_busy:
                    raise RuntimeError("Finish the current recording first.")
                await self.test(ws, data)
            elif action == "preview":
                engine = TTSEngine()
                engine.engine = "local" if data.get("tts_engine") == "local" else "edge"
                engine.set_voice(data.get("tts_voice"), data.get("tts_rate"))
                engine.pitch = data.get("tts_pitch", "+0Hz")
                engine.set_enabled(True)
                text = ("Halo, saya Salieri. Ini contoh suara saya." if engine.voice.startswith("id-")
                        else "Hi, I'm Salieri. This is how I sound.")
                packet = await asyncio.wait_for(tts_packet(engine, text), 15)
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
        except Exception as exc:
            log.warning("Voice %s failed: %s", action, exc)
            message = {"download": "Download failed. Check your connection and disk space, then retry.",
                       "inventory": "Cannot read the Whisper cache.",
                       "test": "Cannot test microphone. Check the input device and permissions.",
                       "preview": "Voice preview failed. Check your voice and connection."}[action]
            await self.send(ws, action, error=message)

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
                if not engine.recording:
                    raise RuntimeError("Input disconnected")
                level = round(engine.level, 3)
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
