"""
Salieri AI - Desktop AI Companion Backend
Inspired by the Amadeus system from Steins;Gate 0

Architecture:
- WebSocket server for real-time communication with Electron frontend
- Ollama LLM for local, free AI conversation
- faster-whisper for local speech-to-text
- Edge TTS for free, natural text-to-speech
- SQLite + vector embeddings for persistent memory
- Personality system based on character cards
"""

import asyncio
import json
import base64
import io
import wave
import uuid
import logging
import os
import multiprocessing
from datetime import datetime
from pathlib import Path
from typing import Optional

# Required for frozen (PyInstaller) builds on Windows: sentence_transformers /
# joblib spawn multiprocessing workers, which re-executes the entrypoint.
multiprocessing.freeze_support()

# Auto-load .env file.
# When frozen with PyInstaller, __file__ points inside the temp extraction dir,
# so also check next to the executable and in the current working directory.
def _candidate_env_paths():
    import sys
    paths = [Path(__file__).parent / ".env", Path.cwd() / ".env"]
    if getattr(sys, "frozen", False):  # PyInstaller bundle
        paths.insert(0, Path(sys.executable).parent / ".env")
    return paths

try:
    from dotenv import load_dotenv
    for env_path in _candidate_env_paths():
        if env_path.exists():
            load_dotenv(env_path)
            logging.info(f"Loaded .env from {env_path}")
            break
except ImportError:
    pass  # python-dotenv not installed, use system env vars

BACKEND_DIR = Path(__file__).parent
# Runtime-installed modules (Settings -> Modules) are pip-installed with
# --target into a folder next to the backend source (NOT the embedded
# site-packages), so the app stays self-contained. Prepending it to sys.path
# lets the backend import them. Must happen before llm/memory/tts/stt imports.
MODULES_DIR = BACKEND_DIR / "py_modules"
import sys as _sys
if str(MODULES_DIR) not in _sys.path:
    _sys.path.insert(0, str(MODULES_DIR))

import websockets
from websockets.asyncio.server import serve

from llm import LLMEngine
from memory import MemoryStore
from personality import PersonalityEngine
from settings import SettingsStore
from tts import TTSEngine
from stt import STTEngine

from events import EventBus, Event
from agent_state import AgentState, AgentStateManager
from proactive import ProactiveEngine
from tools.base import ToolRegistry
from tools.reminders import ReminderStore, parse_time, parse_reminder_intent, reminder_scheduler
from tools.reminder_tools import SetReminderTool, ListRemindersTool, CancelReminderTool

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("salieri-backend")


def _data_dir() -> Path:
    """Writable directory for persistent data (settings + memory DB).

    Dev runs write next to the source. Packaged runs must NOT: the backend is
    a sidecar under ``<installDir>/resources/backend`` — in Program Files that
    is not user-writable (and for the portable build it's a temp dir that is
    wiped between launches). Detect packaged mode by an embedded-Python
    sibling (``python/python.exe`` next to the backend source) or PyInstaller's
    ``sys.frozen``, and store data under the user's app-data folder instead.
    """
    import sys
    packaged = (
        getattr(sys, "frozen", False)  # PyInstaller bundle
        or (BACKEND_DIR / "python" / "python.exe").exists()  # embedded sidecar
    )
    if packaged:
        base = Path(os.getenv("APPDATA", Path.home() / "AppData/Roaming"))
        d = base / "Salieri"
        d.mkdir(parents=True, exist_ok=True)
        (d / "memory").mkdir(parents=True, exist_ok=True)
        return d
    (BACKEND_DIR / "memory").mkdir(exist_ok=True)
    return BACKEND_DIR


DATA_DIR = _data_dir()

# Shared across connections: a new SalieriBackend is constructed per WebSocket
# client, so the settings store must live at module scope to stay consistent.
SETTINGS = SettingsStore(DATA_DIR / ("settings.local.json" if DATA_DIR == BACKEND_DIR else "settings.json"))


def _safe_error(error, client):
    text = str(error) or "Request timed out. Check the endpoint and try again."
    key = getattr(client, "api_key", "")
    if key:
        text = text.replace(key, "[redacted]")
    return text[:300]


class SalieriBackend:
    """Main backend orchestrator for Salieri AI."""

    def __init__(self):
        self.settings = SETTINGS
        self.llm = LLMEngine(self.settings.effective())
        self.memory = MemoryStore(DATA_DIR / "memory" / "salieri.db")
        self.reminders = ReminderStore(DATA_DIR / "memory" / "salieri.db")
        self.personality = PersonalityEngine()
        self.tts = TTSEngine()
        self.stt = STTEngine()
        self.active_voice_call = False
        self.events = EventBus()
        self.tool_registry = ToolRegistry()
        self.tool_registry.register(SetReminderTool(self.reminders))
        self.tool_registry.register(ListRemindersTool(self.reminders))
        self.tool_registry.register(CancelReminderTool(self.reminders))
        self.state_manager = AgentStateManager(self.events)
        self.proactive = ProactiveEngine()
        self.websocket = None
        self._scheduler_task = None
        self._voice_task: Optional[asyncio.Task] = None
        self._voice_id = None
        self._stop_recording = asyncio.Event()
        self.protocol_version = 0
        self.heartbeat_interval = 30
        # Apply the persisted voice/personality settings from the last session
        # so the first chat already reflects what the user configured.
        self._apply_user_settings()

    def _apply_user_settings(self):
        """Push voice + personality settings into the engines.

        Idempotent — called at startup and again after every successful
        settings update. Failures here must never break chat, so this only
        touches presentation (voice, prompt style), never the LLM client.
        """
        eff = self.settings.effective()
        self.personality.apply_settings(eff)

        self.tts.set_enabled(eff["tts_enabled"])
        self.tts.set_voice(eff["tts_voice"] or self.personality.default_voice,
                           eff["tts_rate"] or self.personality.default_rate)

        # Configure proactive behavior from settings.
        self.proactive.configure(
            level=eff.get("proactivity_level", "off"),
            greeting=self.personality.get_greeting(),
            user_name=self.memory.get_user_profile().get("name", ""),
        )

    async def handle_message(self, websocket, data: dict):
        """Route incoming messages from the frontend."""
        msg_type = data.get("type", "")

        # Forward system events from the Tauri shell to the event bus.
        if msg_type == "system_event":
            event_name = data.get("event", "")
            if event_name in ("focus", "blur"):
                await self.events.emit(Event(
                    type=f"system.{event_name}",
                    data=data.get("data", {}),
                    source="tauri",
                ))
            return

        if msg_type == "chat":
            await self.handle_chat(websocket, data.get("content", ""))

        elif msg_type == "stt_start":
            await self.handle_stt_start(websocket, data.get("voice_turn"),
                                        data.get("hands_free") is True and self.active_voice_call)

        elif msg_type == "stt_stop":
            if self._voice_task and self._voice_id == data.get("voice_turn"):
                self._stop_recording.set()

        elif msg_type == "stt_cancel":
            if self._voice_id == data.get("voice_turn"):
                await self.cancel_voice()

        elif msg_type == "voice_call_start":
            self.active_voice_call = True
            await self.send_json(websocket, {"type": "status", "status": "connected"})

        elif msg_type == "voice_call_end":
            self.active_voice_call = False
            await self.cancel_voice()
            await self.send_json(websocket, {"type": "status", "status": "idle"})

        elif msg_type == "get_settings":
            await self.send_json(websocket, {
                "type": "settings",
                "settings": self.settings.public(),
            })

        elif msg_type == "load_history":
            await self.handle_load_history(websocket, data.get("limit", 100), data.get("offset", 0))

        elif msg_type == "clear_history":
            await self.handle_clear_history(websocket)

        elif msg_type == "set_reminder":
            await self.handle_set_reminder(websocket, data)

        elif msg_type == "list_reminders":
            await self.handle_list_reminders(websocket)

        elif msg_type == "cancel_reminder":
            await self.handle_cancel_reminder(websocket, data.get("query", ""))

        elif msg_type == "update_settings":
            await self.handle_update_settings(websocket, data.get("settings", {}))

        elif msg_type == "list_models":
            await self.handle_list_models(websocket, data.get("settings"))

        elif msg_type == "test_connection":
            await self.handle_test_connection(websocket, data.get("settings"))

        elif msg_type == "handshake":
            version = data.get("protocol_version", 0)
            self.protocol_version = min(version, 1)
            interval = data.get("heartbeat_interval", 30)
            self.heartbeat_interval = max(5, min(interval, 120))
            response = {
                "type": "handshake_ack",
                "protocol_version": self.protocol_version,
                "heartbeat_interval": self.heartbeat_interval,
                "server_version": "1.1.0",
            }
            msg_id = data.get("id")
            if msg_id is not None:
                response["id"] = msg_id
            await self.send_json(websocket, response)


        elif msg_type == "ping":
            response = {"type": "pong"}
            msg_id = data.get("id")
            if msg_id is not None:
                response["id"] = msg_id
            await self.send_json(websocket, response)

        else:
            await self.send_json(websocket, {
                "type": "error",
                "message": f"Unknown message type: {msg_type}"
            })

    async def handle_chat(self, websocket, content: str):
        """Process a chat message through the full pipeline.

        Uses LLM function calling when tools are available.  The LLM can
        invoke tools (e.g. set_reminder) and the results are fed back into
        the conversation for a natural response.  Falls back to regex-based
        reminder detection when function calling is not supported.
        """
        try:
            await self.events.emit(Event(type="user.chat", data={"content": content}, source="user"))
            await self.state_manager.transition(AgentState.THINKING)

            # Extract personal facts before building the prompt.
            try:
                await asyncio.to_thread(self.memory.extract_facts, content)
            except Exception as fact_err:
                logger.warning(f"Fact extraction failed (non-critical): {fact_err}")

            # Retrieve relevant memories, recent context, and compressed history
            memories = self.memory.search(content, limit=5)
            recent_context = self.memory.get_recent_context(count=10)
            summarized_context = self.memory.get_summarized_context(limit=5)
            profile = self.memory.profile_summary()

            # Build the message array with personality, memory, and context
            messages = self.personality.build_messages(
                content, memories, recent_context, user_profile=profile
            )

            if self.active_voice_call:
                messages.insert(1, {
                    "role": "system",
                    "content": "This is a spoken conversation. Reply naturally in one or two short "
                               "sentences unless asked for detail. Avoid Markdown, lists and stage directions.",
                })

            # Inject compressed long-term context
            if summarized_context:
                system_idx = next(
                    (i for i, m in enumerate(messages) if m["role"] == "system"),
                    0,
                )
                for j, summary_msg in enumerate(summarized_context):
                    messages.insert(system_idx + 1 + j, summary_msg)

            # --- Tool-calling loop ---
            # Try LLM function calling first.  If the model returns tool
            # calls, execute them and feed results back for up to 3 rounds.
            tool_schemas = self.tool_registry.schemas()
            response_text = ""
            used_tools = False
            tool_outputs = []
            reminder_intent = parse_reminder_intent(content)


            for _round in range(0 if reminder_intent else 3):
                try:
                    result = await self.llm.chat_with_tools(messages, tool_schemas)
                except Exception:
                    break  # fall through to streaming

                if not result.get("tool_calls"):
                    response_text = result.get("content", "")
                    if response_text:
                        used_tools = True
                    break

                # Execute each tool call
                used_tools = True
                messages.append({"role": "assistant", "content": result.get("content", ""), "tool_calls": [
                    {"id": tc["id"], "type": "function", "function": {"name": tc["name"], "arguments": json.dumps(tc["arguments"]) if self.llm.provider == "openai" else tc["arguments"]}}
                    for tc in result["tool_calls"]
                ]})

                await self.state_manager.transition(AgentState.WORKING)
                for tc in result["tool_calls"]:
                    tool_result = await self.tool_registry.execute(tc["name"], tc["arguments"])
                    tool_outputs.append(tool_result.output)
                    messages.append({
                        "role": "tool",
                        "tool_call_id": tc["id"],
                        "content": tool_result.output,
                    })

                    # Emit tool-specific events
                    if tc["name"] == "set_reminder" and tool_result.success:
                        await self.send_json(websocket, {
                            "type": "reminder_set",
                            **tool_result.data,
                        })
                await self.state_manager.transition(AgentState.THINKING)
                # Loop to let the LLM generate a natural response incorporating tool results

            # If tool calling produced a response, send it directly.
            # Otherwise fall back to streaming (model may not support tools).
            if tool_outputs and not response_text:
                response_text = "\n".join(tool_outputs)
            if used_tools and response_text:
                await self.send_json(websocket, {
                    "type": "chat_stream",
                    "content": response_text,
                    "streamId": "current",
                })
                await self.send_json(websocket, {"type": "stream_end"})
            elif not used_tools:
                # Regex fallback for reminder detection (models without tool support)
                if reminder_intent:
                    fire_at = parse_time(reminder_intent["fire_at"])
                    reminder_id = self.reminders.add_reminder(
                        reminder_intent["message"], fire_at, reminder_intent.get("recurring")
                    )
                    await self.send_json(websocket, {
                        "type": "reminder_set",
                        "id": reminder_id,
                        "message": reminder_intent["message"],
                        "fire_at": fire_at,
                        "recurring": reminder_intent.get("recurring"),
                    })
                    when = reminder_intent["fire_at"]
                    repeat = {"daily": "every day", "weekdays": "every weekday", "weekly": "every week"}
                    if reminder_intent.get("recurring") in repeat:
                        when = f"{repeat[reminder_intent['recurring']]} {when}"
                    response_text = f"I'll remind you {when} to {reminder_intent['message']}."
                    await self.send_json(websocket, {
                        "type": "chat_stream",
                        "content": response_text,
                        "streamId": "current",
                    })
                    await self.send_json(websocket, {"type": "stream_end"})
                else:
                    # Standard streaming response
                    async for chunk in self.llm.chat_stream(messages):
                        response_text += chunk
                        await self.send_json(websocket, {
                            "type": "chat_stream",
                            "content": chunk,
                            "streamId": "current",
                        })
                    await self.send_json(websocket, {"type": "stream_end"})

            if not response_text.strip():
                raise ValueError("The model returned no text. Check the model ID in Settings.")

            # Detect emotion from response
            emotion = self.personality.detect_emotion(response_text)

            # Send final response with emotion
            await self.send_json(websocket, {
                "type": "chat_response",
                "content": response_text,
                "emotion": emotion,
            })

            await self.state_manager.transition(AgentState.IDLE)

            # Store conversation in memory
            self.memory.store_conversation(content, response_text, emotion=emotion)

            # Generate TTS audio. Non-critical: a hung edge-tts call (flaky
            # network) must never block the chat loop, so it's bounded by a
            # timeout. `tts_done` is ALWAYS sent — success, failure, or TTS
            # disabled — so clients have a deterministic end-of-turn marker.
            audio_base64 = None
            try:
                audio_base64 = await asyncio.wait_for(
                    self.tts.generate(response_text), timeout=30
                )
                if audio_base64:
                    await self.send_json(websocket, {
                        "type": "tts_audio",
                        "audio": audio_base64,
                    })
            except asyncio.TimeoutError:
                logger.warning("TTS timed out after 30s (non-critical), skipping audio")
            except Exception as tts_err:
                logger.warning(f"TTS failed (non-critical): {tts_err}")
            finally:
                done = {"type": "tts_done"}
                if self.active_voice_call and self.tts.enabled and not audio_base64:
                    done["audio_unavailable"] = True
                await self.send_json(websocket, done)

        except Exception as e:
            await self.state_manager.transition(AgentState.IDLE)
            logger.error("Chat error: %s", type(e).__name__)
            await self.send_json(websocket, {
                "type": "error",
                "message": f"Failed to generate response: {_safe_error(e, self.llm)}"
            })

    async def handle_load_history(self, websocket, limit: int = 100, offset: int = 0):
        """Restore prior exchanges so the UI isn't blank on every launch.

        Runs on a worker thread: sqlite reads can block when the DB is large,
        and we never want to stall the websocket loop.

        Supports pagination via offset for loading older history on scroll.
        """
        try:
            limit = max(1, min(int(limit or 100), 1000))
        except (TypeError, ValueError):
            limit = 100
        try:
            offset = max(0, int(offset or 0))
        except (TypeError, ValueError):
            offset = 0
        try:
            history = await asyncio.to_thread(self.memory.get_history, limit, offset)
            total = await asyncio.to_thread(self.memory.get_conversation_count)
            await self.send_json(websocket, {
                "type": "history",
                "history": history,
                "total": total,
                "offset": offset,
                "has_more": offset + limit < total,
            })
        except Exception as e:
            logger.error(f"History load failed: {e}")
            await self.send_json(websocket, {
                "type": "error",
                "message": f"Failed to load history: {str(e)}",
            })

    async def handle_clear_history(self, websocket):
        """Wipe stored exchanges and tell the UI to clear its transcript."""
        try:
            removed = await asyncio.to_thread(self.memory.clear_conversations)
            await self.send_json(websocket, {"type": "history_cleared", "removed": removed})
            logger.info(f"Cleared {removed} conversation exchanges")
        except Exception as e:
            logger.error(f"History clear failed: {e}")
            await self.send_json(websocket, {
                "type": "error",
                "message": f"Failed to clear history: {str(e)}",
            })

    async def handle_set_reminder(self, websocket, data: dict):
        """Create a new reminder."""
        message = data.get("message", "")
        fire_at_str = data.get("fire_at", "")
        recurring = data.get("recurring")

        try:
            fire_at = parse_time(fire_at_str)
            if fire_at is None:
                await self.send_json(websocket, {
                    "type": "error",
                    "message": "Could not parse time. Use formats like 'in 5 minutes', 'at 18:00', 'tomorrow at 19:00', or ISO format.",
                })
                return

            reminder_id = self.reminders.add_reminder(message, fire_at, recurring)
            await self.send_json(websocket, {
                "type": "reminder_set",
                "id": reminder_id,
                "message": message,
                "fire_at": fire_at,
                "recurring": recurring,
            })
            logger.info(f"Reminder set: {message} at {fire_at}")
        except Exception as e:
            logger.error(f"Failed to set reminder: {e}")
            await self.send_json(websocket, {
                "type": "error",
                "message": f"Failed to set reminder: {str(e)}",
            })

    async def handle_list_reminders(self, websocket):
        """List all pending reminders."""
        try:
            reminders = self.reminders.list_reminders()
            await self.send_json(websocket, {
                "type": "reminders_list",
                "reminders": reminders,
            })
        except Exception as e:
            logger.error(f"Failed to list reminders: {e}")
            await self.send_json(websocket, {
                "type": "error",
                "message": f"Failed to list reminders: {str(e)}",
            })

    async def handle_cancel_reminder(self, websocket, query: str):
        """Cancel a reminder by id or message."""
        try:
            removed = self.reminders.cancel_reminder(query)
            if removed == 0:
                await self.send_json(websocket, {
                    "type": "error",
                    "message": "No reminder found matching query.",
                })
            else:
                await self.send_json(websocket, {
                    "type": "reminder_cancelled",
                    "removed": removed,
                })
        except Exception as e:
            logger.error(f"Failed to cancel reminder: {e}")
            await self.send_json(websocket, {
                "type": "error",
                "message": f"Failed to cancel reminder: {str(e)}",
            })

    async def handle_update_settings(self, websocket, patch: dict):
        """Persist new settings and rebuild the LLM client in place.

        On failure the previous working client is restored so a bad base URL or
        key can't leave the app unable to chat.
        """
        previous = self.llm
        try:
            patch = dict(patch)
            switch_voice = patch.get("mascot_character") and (
                patch["mascot_character"] != self.settings.get("mascot_character")
                or "tts_voice" not in patch
            )
            if switch_voice:
                persona = PersonalityEngine()
                persona.apply_settings(self.settings.preview(patch).effective())
                patch.setdefault("tts_voice", persona.default_voice)
                patch.setdefault("tts_rate", persona.default_rate)
            candidate = self.settings.preview(patch)
            client = LLMEngine(candidate.effective())
            public = self.settings.update(patch)
            self.llm = client
            self._apply_user_settings()
            if switch_voice:
                self.tts.set_voice(self.personality.default_voice, self.personality.default_rate)
            await self.send_json(websocket, {
                "type": "settings",
                "settings": public,
                "saved": True,
            })
            logger.info(
                f"Settings updated: provider={self.llm.provider} "
                f"model={self.llm.model} base_url={self.llm.base_url}"
            )
        except Exception as e:
            self.llm = previous
            logger.error(f"Settings update failed: {e}")
            await self.send_json(websocket, {
                "type": "error",
                "message": f"Failed to apply settings: {str(e)}",
            })

    def _preview_client(self, patch):
        if patch is None:
            return self.llm
        return LLMEngine(self.settings.preview(patch).effective())

    async def handle_list_models(self, websocket, patch=None):
        """Browse the unsaved endpoint without replacing the live client."""
        client = None
        try:
            client = self._preview_client(patch)
            models = await asyncio.wait_for(client.list_models(), timeout=15)
            await self.send_json(websocket, {"type": "models", "models": models})
        except Exception as e:
            await self.send_json(websocket, {"type": "models", "models": [], "message": _safe_error(e, client)})

    async def handle_test_connection(self, websocket, patch=None):
        client = None
        try:
            client = self._preview_client(patch)
            reply = await asyncio.wait_for(client.chat(
                [{"role": "user", "content": "Reply with the single word: OK"}]
            ), timeout=25)
            if not reply.strip():
                raise ValueError("No text returned by this model.")
            await self.send_json(websocket, {
                "type": "test_result", "ok": True,
                "message": f"{client.provider}/{client.model} replied: {reply.strip()[:60]}",
            })
        except Exception as e:
            await self.send_json(websocket, {
                "type": "test_result", "ok": False, "message": _safe_error(e, client),
            })

    @property
    def voice_busy(self):
        return self._voice_task is not None and not self._voice_task.done()

    async def handle_stt_start(self, websocket, turn=None, hands_free=False):
        if self.voice_busy:
            return
        self._stop_recording.clear()
        self._voice_id = turn
        try:
            await asyncio.to_thread(self.stt.start_listening)
        except Exception as exc:
            await asyncio.to_thread(self.stt.cleanup)
            await self.send_json(websocket, {
                "type": "error", "voice_turn": turn,
                "message": f"Failed to start microphone: {exc}",
            })
            return
        await self.state_manager.transition(AgentState.LISTENING)
        await self.send_json(websocket, {
            "type": "status", "status": "listening", "voice_turn": turn,
        })
        # Keep the websocket reader available for hangup, cancel and heartbeat.
        self._voice_task = asyncio.create_task(self._voice_turn(websocket, hands_free))

    async def _capture(self, websocket, hands_free):
        endpoint = asyncio.create_task(self.stt.wait_for_utterance(hands_free=hands_free))
        stop = asyncio.create_task(self._stop_recording.wait())
        try:
            while True:
                done, _ = await asyncio.wait(
                    (endpoint, stop), timeout=0.1, return_when=asyncio.FIRST_COMPLETED
                )
                if endpoint in done:
                    return endpoint.result()
                if stop in done:
                    return "manual"
                if self._voice_id:
                    await self.send_json(websocket, {
                        "type": "mic_level", "level": round(self.stt.level, 3),
                    })
        finally:
            endpoint.cancel()
            stop.cancel()
            await asyncio.gather(endpoint, stop, return_exceptions=True)

    async def _voice_turn(self, websocket, hands_free):
        try:
            reason = await self._capture(websocket, hands_free)
            if reason in ("timeout", "cancelled"):
                await asyncio.to_thread(self.stt.cleanup)
                if reason == "timeout":
                    await self.send_json(websocket, {"type": "voice_paused", "message": "No speech detected. Microphone paused."})
                return
            await self.state_manager.transition(AgentState.WORKING)
            await self.send_json(websocket, {"type": "status", "status": "transcribing"})
            text = await self.stt.stop_and_transcribe()
            if not text or not text.strip():
                await self.send_json(websocket, {"type": "voice_paused", "message": "I didn't catch that. Try again."})
                return
            await self.send_json(websocket, {"type": "stt_result", "content": text})
            await self.handle_chat(websocket, text)
        except Exception as exc:
            await asyncio.to_thread(self.stt.cleanup)
            await self.send_json(websocket, {"type": "error", "message": f"Speech recognition failed: {exc}"})
        finally:
            await self.state_manager.transition(AgentState.IDLE)

    async def cancel_voice(self):
        if self.voice_busy:
            self._voice_task.cancel()
            await asyncio.gather(self._voice_task, return_exceptions=True)
        self._voice_task = None
        self._voice_id = None
        await asyncio.to_thread(self.stt.cleanup)
        await self.state_manager.transition(AgentState.IDLE)

    async def send_json(self, websocket, data: dict):
        """Send JSON to the frontend."""
        try:
            if self._voice_id and asyncio.current_task() is self._voice_task:
                data = {**data, "voice_turn": self._voice_id}
            await websocket.send(json.dumps(data))
        except websockets.exceptions.ConnectionClosed:
            pass


async def _fire_reminder(backend: "SalieriBackend", reminder: dict):
    """Callback invoked when a reminder is due: broadcast to websocket and trigger TTS."""
    reminder_obj = {
        "id": reminder["id"],
        "message": reminder["message"],
        "time": reminder["fire_at"],
        "fired_at": int(datetime.now().timestamp()),
    }
    if backend.websocket:
        await backend.send_json(backend.websocket, {
            "type": "reminder_fired",
            "reminder": reminder_obj,
        })
        if backend.voice_busy or backend.active_voice_call:
            return
        try:
            audio_base64 = await asyncio.wait_for(
                backend.tts.generate(reminder["message"]), timeout=30
            )
            if audio_base64:
                await backend.send_json(backend.websocket, {
                    "type": "tts_audio",
                    "audio": audio_base64,
                })
        except asyncio.TimeoutError:
            pass
        finally:
            await backend.send_json(backend.websocket, {"type": "tts_done"})


async def handler(websocket):
    """Handle a new WebSocket connection."""
    backend = SalieriBackend()
    backend.websocket = websocket
    logger.info("Client connected")

    # Start proactive behavior — sends greeting, monitors idle, etc.
    async def proactive_send(prompt: str):
        if not backend.voice_busy and not backend.active_voice_call:
            await backend.handle_chat(websocket, prompt)

    backend.proactive.start(backend.events, proactive_send)

    # Forward agent state changes to the frontend.
    async def on_state_change(event):
        if backend.websocket:
            await backend.send_json(backend.websocket, {
                "type": "agent_state",
                "state": event.data.get("new_state", "idle"),
            })

    backend.events.on("agent.state_change", on_state_change)

    backend._scheduler_task = asyncio.create_task(
        reminder_scheduler(backend.reminders, lambda r: _fire_reminder(backend, r))
    )

    try:
        async for message in websocket:
            try:
                data = json.loads(message)
                await backend.handle_message(websocket, data)
                if data.get("type") == "load_history" and not data.get("offset"):
                    await backend.events.emit(Event(type="system.connected", source="websocket"))
            except json.JSONDecodeError:
                await backend.send_json(websocket, {
                    "type": "error",
                    "message": "Invalid JSON"
                })
    except websockets.exceptions.ConnectionClosed:
        logger.info("Client disconnected")
    finally:
        if backend._scheduler_task:
            backend._scheduler_task.cancel()
            try:
                await backend._scheduler_task
            except asyncio.CancelledError:
                pass
        backend.proactive.stop()
        await backend.cancel_voice()
        backend.memory.close()
        backend.reminders.close()


async def main():
    import argparse
    parser = argparse.ArgumentParser(description="Salieri AI backend")
    parser.add_argument("--port", type=int, default=9876, help="WebSocket port")
    args, _unknown = parser.parse_known_args()

    port = args.port
    logger.info(f"Salieri AI backend starting on ws://localhost:{port}")
    origins = [None, "http://tauri.localhost", "https://tauri.localhost", "tauri://localhost",
               "http://localhost:5174", "http://localhost:5173", "file://", "null"]
    async with serve(handler, "localhost", port, origins=origins):
        await asyncio.Future()  # Run forever


if __name__ == "__main__":
    asyncio.run(main())