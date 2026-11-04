"""
Proactive behavior engine for Salieri.

Monitors events from the event bus and initiates conversation when
appropriate.  Behaviors are governed by the proactivity_level setting:

    off    — never initiate (default, backward-compatible)
    low    — greetings only (on connect)
    medium — greetings + break reminders + idle check-ins
    high   — all of medium + context-aware reactions (focus change)

Each trigger has a cooldown to prevent spamming the user.
"""

import asyncio
import logging
import time
from datetime import datetime
from typing import Callable, Awaitable, Optional

from events import Event, EventBus

logger = logging.getLogger("salieri.proactive")

# Minimum seconds between proactive messages per trigger type.
_COOLDOWNS = {
    "greeting": 3600 * 4,    # 4 hours between greetings
    "break": 3600 * 1,       # 1 hour between break reminders
    "idle": 1800,            # 30 min between idle check-ins
    "focus": 300,            # 5 min between focus reactions
}

# How long (seconds) the user must be idle before an idle check-in.
IDLE_THRESHOLD = 1800  # 30 minutes


class ProactiveEngine:
    """Watches events and generates proactive messages.

    Call ``start(bus, send_fn, personality)`` to begin monitoring.
    ``send_fn`` is an async callable that sends a message to the user
    (typically triggers a chat response from the LLM).
    """

    def __init__(self) -> None:
        self.level: str = "off"
        self._last_fired: dict[str, float] = {}
        self._last_user_activity: float = time.time()
        self._task: Optional[asyncio.Task] = None
        self._send_fn: Optional[Callable[[str], Awaitable[None]]] = None
        self._greeting_text: str = ""
        self._user_name: str = ""

    def configure(self, level: str, greeting: str = "", user_name: str = "") -> None:
        """Update proactivity settings."""
        valid = ("off", "low", "medium", "high")
        self.level = level if level in valid else "off"
        self._greeting_text = greeting
        self._user_name = user_name
        logger.info("Proactive level set to: %s", self.level)

    def start(self, bus: EventBus, send_fn: Callable[[str], Awaitable[None]]) -> None:
        """Register event handlers and start the idle-check loop."""
        self._send_fn = send_fn

        bus.on("system.connected", self._on_connected)
        bus.on("system.focus", self._on_focus)
        bus.on("user.chat", self._on_user_activity)
        bus.on("user.voice", self._on_user_activity)

        if self._task is None or self._task.done():
            self._task = asyncio.ensure_future(self._idle_loop())

    def stop(self) -> None:
        """Stop the idle-check loop."""
        if self._task and not self._task.done():
            self._task.cancel()

    def _can_fire(self, trigger: str) -> bool:
        """Check cooldown for a trigger type."""
        if self.level == "off":
            return False
        now = time.time()
        cooldown = _COOLDOWNS.get(trigger, 300)
        last = self._last_fired.get(trigger, 0)
        return (now - last) >= cooldown

    def _mark_fired(self, trigger: str) -> None:
        self._last_fired[trigger] = time.time()

    async def _send(self, trigger: str, prompt: str) -> None:
        """Fire a proactive message if cooldown allows."""
        if not self._can_fire(trigger):
            return
        if not self._send_fn:
            return
        self._mark_fired(trigger)
        logger.info("Proactive trigger: %s", trigger)
        try:
            await self._send_fn(prompt)
        except Exception:
            logger.exception("Proactive send failed for trigger %s", trigger)

    # --- Event handlers ---

    async def _on_connected(self, event: Event) -> None:
        """Send a greeting when the client connects."""
        if self.level == "off":
            return
        name_part = f" {self._user_name}" if self._user_name else ""
        hour = datetime.now().hour
        if hour < 12:
            time_greeting = "Good morning"
        elif hour < 17:
            time_greeting = "Good afternoon"
        else:
            time_greeting = "Good evening"

        prompt = (
            f"[System: The user{name_part} just opened the app. "
            f"It's {time_greeting.lower()} ({datetime.now().strftime('%H:%M')}). "
            f"Greet them naturally in character. Keep it brief — one or two sentences.]"
        )
        await self._send("greeting", prompt)

    async def _on_focus(self, event: Event) -> None:
        """React when the app regains focus (medium+ only)."""
        if self.level not in ("medium", "high"):
            return
        self._last_user_activity = time.time()

    async def _on_user_activity(self, event: Event) -> None:
        """Track user activity for idle detection."""
        self._last_user_activity = time.time()

    async def _idle_loop(self) -> None:
        """Periodic check for user idleness (medium+ only)."""
        try:
            while True:
                await asyncio.sleep(60)
                if self.level not in ("medium", "high"):
                    continue

                idle_seconds = time.time() - self._last_user_activity
                if idle_seconds >= IDLE_THRESHOLD:
                    prompt = (
                        f"[System: The user has been idle for "
                        f"{int(idle_seconds // 60)} minutes. "
                        f"Check in briefly — suggest a break or ask if they need "
                        f"anything. Stay in character. One sentence max.]"
                    )
                    await self._send("idle", prompt)
                    # Reset so we don't immediately fire again
                    self._last_user_activity = time.time()

                # Break reminder — suggest a break every hour
                hour = datetime.now().hour
                if 9 <= hour <= 22 and self._can_fire("break"):
                    # Only fire if user has been active (not idle)
                    if idle_seconds < IDLE_THRESHOLD:
                        prompt = (
                            "[System: It's been a while since the last break. "
                            "Gently suggest the user take a short break. "
                            "Stay in character. One sentence.]"
                        )
                        await self._send("break", prompt)
        except asyncio.CancelledError:
            pass
