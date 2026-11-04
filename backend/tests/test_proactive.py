"""Tests for proactive.py — ProactiveEngine behavior."""

import asyncio
import time
import pytest
from unittest.mock import AsyncMock
from events import EventBus, Event
from proactive import ProactiveEngine


@pytest.fixture
def engine():
    return ProactiveEngine()


@pytest.fixture
def bus():
    return EventBus()


async def test_off_level_does_not_fire(engine, bus):
    send_fn = AsyncMock()
    engine.configure(level="off")
    engine.start(bus, send_fn)

    await bus.emit(Event(type="system.connected"))
    await asyncio.sleep(0.05)
    send_fn.assert_not_called()
    engine.stop()


async def test_low_level_greets_on_connect(engine, bus):
    send_fn = AsyncMock()
    engine.configure(level="low", user_name="Alice")
    engine.start(bus, send_fn)

    await bus.emit(Event(type="system.connected"))
    await asyncio.sleep(0.05)
    send_fn.assert_called_once()
    prompt = send_fn.call_args[0][0]
    assert "Alice" in prompt
    assert "just opened" in prompt
    engine.stop()


async def test_greeting_respects_cooldown(engine, bus):
    send_fn = AsyncMock()
    engine.configure(level="low")
    engine.start(bus, send_fn)

    await bus.emit(Event(type="system.connected"))
    await asyncio.sleep(0.05)
    assert send_fn.call_count == 1

    # Second connect within cooldown should not fire
    await bus.emit(Event(type="system.connected"))
    await asyncio.sleep(0.05)
    assert send_fn.call_count == 1
    engine.stop()


async def test_user_activity_resets_idle(engine, bus):
    send_fn = AsyncMock()
    engine.configure(level="medium")
    engine.start(bus, send_fn)

    old_time = engine._last_user_activity
    await bus.emit(Event(type="user.chat", data={"content": "hello"}))
    await asyncio.sleep(0.05)
    assert engine._last_user_activity >= old_time
    engine.stop()


async def test_configure_validates_level(engine):
    engine.configure(level="invalid")
    assert engine.level == "off"

    engine.configure(level="medium")
    assert engine.level == "medium"


async def test_stop_cancels_loop(engine, bus):
    send_fn = AsyncMock()
    engine.configure(level="medium")
    engine.start(bus, send_fn)
    assert engine._task is not None
    engine.stop()
    await asyncio.sleep(0.1)
    assert engine._task.done()
