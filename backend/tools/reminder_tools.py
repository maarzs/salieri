"""
Reminder tools — LLM-callable tools for managing reminders.

These replace the regex-based parse_reminder_intent with proper LLM
function calling.  The LLM decides when to call these tools based on
the user's intent.
"""

from tools.base import Tool, ToolResult, RiskLevel
from tools.reminders import ReminderStore, parse_time


class SetReminderTool(Tool):
    """Create a new reminder."""

    name = "set_reminder"
    description = "Create a reminder for the user. Use this when they ask to be reminded about something."
    parameters = {
        "type": "object",
        "properties": {
            "message": {
                "type": "string",
                "description": "What to remind the user about",
            },
            "fire_at": {
                "type": "string",
                "description": "When to fire: 'in N seconds/minutes/hours/days', 'at HH:MM', 'tomorrow at HH:MM', or ISO datetime",
            },
            "recurring": {
                "type": "string",
                "enum": ["daily", "weekdays", "weekly"],
                "description": "Optional recurrence pattern",
            },
        },
        "required": ["message", "fire_at"],
    }
    risk = RiskLevel.SAFE

    def __init__(self, store: ReminderStore):
        self._store = store

    async def execute(self, params: dict) -> ToolResult:
        message = params.get("message", "").strip()
        fire_at_str = params.get("fire_at", "").strip()
        recurring = params.get("recurring")

        if not message:
            return ToolResult(success=False, output="Missing reminder message.")
        if not fire_at_str:
            return ToolResult(success=False, output="Missing reminder time.")

        fire_at = parse_time(fire_at_str)
        if fire_at is None:
            return ToolResult(
                success=False,
                output=f"Could not parse time: '{fire_at_str}'. Try 'in 30 minutes', 'at 14:00', or 'tomorrow at 9am'.",
            )

        reminder_id = self._store.add_reminder(message, fire_at, recurring)
        return ToolResult(
            success=True,
            output=f"Reminder set: '{message}' at {fire_at_str}" + (f" ({recurring})" if recurring else ""),
            data={"id": reminder_id, "message": message, "fire_at": fire_at, "recurring": recurring},
        )


class ListRemindersTool(Tool):
    """List all pending reminders."""

    name = "list_reminders"
    description = "List all pending reminders for the user."
    parameters = {"type": "object", "properties": {}}
    risk = RiskLevel.SAFE

    def __init__(self, store: ReminderStore):
        self._store = store

    async def execute(self, params: dict) -> ToolResult:
        reminders = self._store.list_reminders()
        if not reminders:
            return ToolResult(success=True, output="No pending reminders.")

        from datetime import datetime
        lines = []
        for r in reminders:
            dt = datetime.fromtimestamp(r["fire_at"]).strftime("%Y-%m-%d %H:%M")
            rec = f" ({r['recurring']})" if r.get("recurring") else ""
            lines.append(f"- #{r['id']}: {r['message']} at {dt}{rec}")

        return ToolResult(
            success=True,
            output=f"{len(reminders)} pending reminder(s):\n" + "\n".join(lines),
            data={"reminders": reminders},
        )


class CancelReminderTool(Tool):
    """Cancel a reminder by ID or message text."""

    name = "cancel_reminder"
    description = "Cancel a reminder by its ID number or by matching the message text."
    parameters = {
        "type": "object",
        "properties": {
            "query": {
                "type": "string",
                "description": "Reminder ID (number) or message text to match",
            },
        },
        "required": ["query"],
    }
    risk = RiskLevel.SAFE

    def __init__(self, store: ReminderStore):
        self._store = store

    async def execute(self, params: dict) -> ToolResult:
        query = params.get("query", "").strip()
        if not query:
            return ToolResult(success=False, output="Missing query to identify the reminder.")

        removed = self._store.cancel_reminder(query)
        if removed == 0:
            return ToolResult(success=True, output=f"No reminder found matching '{query}'.")
        return ToolResult(
            success=True,
            output=f"Cancelled {removed} reminder(s).",
            data={"removed": removed},
        )
