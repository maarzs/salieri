"""Tests for events.py — EventBus publish/subscribe system."""

import asyncio
import pytest
from events import EventBus, Event


@pytest.fixture
def bus():
    return EventBus()


async def test_basic_emit_and_receive(bus):
    received = []

    async def handler(event):
        received.append(event)

    bus.on("test.event", handler)
    await bus.emit(Event(type="test.event", data={"key": "val"}))
    assert len(received) == 1
    assert received[0].data == {"key": "val"}


async def test_wildcard_receives_all(bus):
    received = []

    async def handler(event):
        received.append(event.type)

    bus.on("*", handler)
    await bus.emit(Event(type="a"))
    await bus.emit(Event(type="b"))
    assert received == ["a", "b"]


async def test_multiple_handlers(bus):
    calls = []

    async def h1(event):
        calls.append("h1")

    async def h2(event):
        calls.append("h2")

    bus.on("x", h1)
    bus.on("x", h2)
    await bus.emit(Event(type="x"))
    assert set(calls) == {"h1", "h2"}


async def test_off_removes_handler(bus):
    received = []

    async def handler(event):
        received.append(1)

    bus.on("x", handler)
    bus.off("x", handler)
    await bus.emit(Event(type="x"))
    assert received == []


async def test_handler_error_does_not_block_others(bus):
    results = []

    async def bad_handler(event):
        raise ValueError("boom")

    async def good_handler(event):
        results.append("ok")

    bus.on("x", bad_handler)
    bus.on("x", good_handler)
    await bus.emit(Event(type="x"))
    assert results == ["ok"]


async def test_recent_history(bus):
    for i in range(5):
        await bus.emit(Event(type=f"event.{i}"))

    history = bus.recent(3)
    assert len(history) == 3
    assert [e.type for e in history] == ["event.2", "event.3", "event.4"]


async def test_clear(bus):
    async def noop(event):
        pass

    bus.on("x", noop)
    await bus.emit(Event(type="x"))
    bus.clear()
    assert bus.recent() == []
    assert bus._handlers == {}
