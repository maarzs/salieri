"""Tests for tools/base.py and tools/reminder_tools.py."""

import asyncio
import pytest
from tools.base import Tool, ToolResult, ToolRegistry, RiskLevel
from tools.reminders import ReminderStore
from tools.reminder_tools import SetReminderTool, ListRemindersTool, CancelReminderTool


@pytest.fixture
def reminder_store(tmp_path):
    return ReminderStore(str(tmp_path / "test.db"))


@pytest.fixture
def registry(reminder_store):
    reg = ToolRegistry()
    reg.register(SetReminderTool(reminder_store))
    reg.register(ListRemindersTool(reminder_store))
    reg.register(CancelReminderTool(reminder_store))
    return reg


# --- ToolRegistry ---

def test_registry_lists_tools(registry):
    tools = registry.list_tools()
    names = {t.name for t in tools}
    assert names == {"set_reminder", "list_reminders", "cancel_reminder"}


def test_registry_schemas_are_valid(registry):
    schemas = registry.schemas()
    assert len(schemas) == 3
    for s in schemas:
        assert s["type"] == "function"
        assert "name" in s["function"]
        assert "parameters" in s["function"]


async def test_registry_unknown_tool(registry):
    result = await registry.execute("nonexistent", {})
    assert not result.success
    assert "Unknown tool" in result.output


# --- SetReminderTool ---

async def test_set_reminder_tool(registry):
    result = await registry.execute("set_reminder", {
        "message": "take a break",
        "fire_at": "in 30 minutes",
    })
    assert result.success
    assert "take a break" in result.output
    assert result.data["id"] > 0


async def test_set_reminder_missing_message(registry):
    result = await registry.execute("set_reminder", {
        "fire_at": "in 10 minutes",
    })
    assert not result.success


async def test_set_reminder_bad_time(registry):
    result = await registry.execute("set_reminder", {
        "message": "test",
        "fire_at": "whenever",
    })
    assert not result.success
    assert "Could not parse" in result.output


# --- ListRemindersTool ---

async def test_list_reminders_empty(registry):
    result = await registry.execute("list_reminders", {})
    assert result.success
    assert "No pending" in result.output


async def test_list_reminders_after_set(registry):
    await registry.execute("set_reminder", {
        "message": "check email",
        "fire_at": "in 1 hours",
    })
    result = await registry.execute("list_reminders", {})
    assert result.success
    assert "check email" in result.output
    assert "1 pending" in result.output


# --- CancelReminderTool ---

async def test_cancel_reminder_by_message(registry):
    await registry.execute("set_reminder", {
        "message": "water plants",
        "fire_at": "in 2 hours",
    })
    result = await registry.execute("cancel_reminder", {"query": "water plants"})
    assert result.success
    assert "Cancelled 1" in result.output

    # Verify it's gone
    list_result = await registry.execute("list_reminders", {})
    assert "No pending" in list_result.output


async def test_cancel_reminder_not_found(registry):
    result = await registry.execute("cancel_reminder", {"query": "nonexistent"})
    assert result.success
    assert "No reminder found" in result.output


# --- Permission model ---

async def test_dangerous_tool_denied():
    class DangerousTool(Tool):
        name = "rm_rf"
        description = "Delete everything"
        parameters = {"type": "object", "properties": {}}
        risk = RiskLevel.DANGEROUS

        async def execute(self, params):
            return ToolResult(success=True, output="deleted")

    reg = ToolRegistry()
    reg.register(DangerousTool())
    result = await reg.execute("rm_rf", {})
    assert not result.success
    assert "confirmation" in result.output.lower()
