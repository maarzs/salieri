"""
Internal event bus for Salieri's agent architecture.

Provides a simple publish/subscribe system so backend components can react
to events without tight coupling.  Events flow through a single EventBus
instance shared across the backend.

Event types are plain strings by convention:
    user.chat          — user sent a chat message
    user.voice         — user spoke (STT result)
    system.focus       — app window gained focus
    system.blur        — app window lost focus
    system.connected   — frontend WebSocket connected
    system.disconnected — frontend WebSocket disconnected
    reminder.fired     — a reminder became due
    reminder.set       — a new reminder was created
    agent.thinking     — agent started processing
    agent.speaking     — agent is generating speech
    agent.idle         — agent returned to idle
"""

import asyncio
import logging
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Awaitable, Callable, Optional

logger = logging.getLogger("salieri.events")

# Type alias for event handlers: async functions receiving an Event.
Handler = Callable[["Event"], Awaitable[None]]


@dataclass
class Event:
    """A single event flowing through the bus."""

    type: str
    data: dict = field(default_factory=dict)
    timestamp: float = field(default_factory=lambda: datetime.utcnow().timestamp())
    source: str = "system"


class EventBus:
    """Async publish/subscribe event bus.

    Usage::

        bus = EventBus()
        bus.on("reminder.fired", my_handler)
        await bus.emit(Event(type="reminder.fired", data={...}))

    Handlers are async callables receiving a single ``Event`` argument.
    Multiple handlers per event type are supported, executed concurrently.
    A wildcard ``"*"`` subscription receives every event.
    """

    def __init__(self) -> None:
        self._handlers: dict[str, list[Handler]] = defaultdict(list)
        self._history: list[Event] = []
        self._max_history = 100

    def on(self, event_type: str, handler: Handler) -> None:
        """Register a handler for an event type (or ``"*"`` for all)."""
        self._handlers[event_type].append(handler)

    def off(self, event_type: str, handler: Handler) -> None:
        """Unregister a previously registered handler."""
        handlers = self._handlers.get(event_type, [])
        try:
            handlers.remove(handler)
        except ValueError:
            pass

    async def emit(self, event: Event) -> None:
        """Publish an event to all matching handlers.

        Handlers for the specific event type AND wildcard ``"*"`` handlers
        are all invoked concurrently via ``asyncio.gather``.  A failing
        handler logs the error but does not prevent other handlers from
        running.
        """
        self._history.append(event)
        if len(self._history) > self._max_history:
            self._history = self._history[-self._max_history:]

        specific = self._handlers.get(event.type, [])
        wildcard = self._handlers.get("*", [])
        all_handlers = specific + wildcard

        if not all_handlers:
            return

        logger.debug("Event %s → %d handler(s)", event.type, len(all_handlers))

        tasks = []
        for handler in all_handlers:
            tasks.append(self._safe_call(handler, event))
        await asyncio.gather(*tasks)

    async def _safe_call(self, handler: Handler, event: Event) -> None:
        """Call a handler, catching and logging any exception."""
        try:
            await handler(event)
        except Exception:
            logger.exception(
                "Handler %s failed for event %s", handler.__name__, event.type
            )

    def recent(self, limit: int = 20) -> list[Event]:
        """Return the most recent events (for debugging / UI display)."""
        return list(self._history[-limit:])

    def clear(self) -> None:
        """Remove all handlers and history."""
        self._handlers.clear()
        self._history.clear()
