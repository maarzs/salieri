# Agent Architecture

## Current State

Salieri is currently a chatbot with memory, not an agent. It:
- Responds to user messages via LLM
- Extracts and recalls facts
- Detects emotion in responses
- Sets reminders via regex pattern matching
- Has no tool execution capability
- Has no proactive behavior
- Has no event-driven actions

The TOOLS constant in llm.py defines function-calling schemas for set_reminder, list_reminders, and cancel_reminder, but these are never passed to the LLM. Reminder detection uses regex (parse_reminder_intent) instead.

## Target Agent Model

### State Machine

```
           ┌──────────┐
           │   IDLE   │◄──────────────────┐
           └────┬─────┘                   │
                │ event received          │ done
           ┌────▼─────┐             ┌─────┴──────┐
           │ THINKING │────────────►│  SPEAKING   │
           └────┬─────┘             └────────────┘
                │ tool needed
           ┌────▼─────┐
           │ WORKING  │
           └────┬─────┘
                │ result
           ┌────▼─────┐
           │ THINKING │ (re-evaluate with tool result)
           └──────────┘
```

### Tool Interface

```python
class Tool:
    name: str
    description: str
    parameters: dict  # JSON Schema

    async def execute(self, params: dict) -> str:
        ...
```

Tools should be registered, not hardcoded. The LLM receives tool schemas via function calling protocol. Tool execution results feed back into the conversation.

### Planned Tools

| Tool | Stage | Description |
|------|-------|-------------|
| set_reminder | 7 | Create a reminder (replace regex detection) |
| list_reminders | 7 | Show pending reminders |
| cancel_reminder | 7 | Cancel a reminder |
| web_search | 7 | Search the web |
| read_file | 7 | Read a local file (with permission) |
| clipboard | 7 | Read/write clipboard (opt-in) |
| open_url | 7 | Open URL in default browser |
| run_command | 8+ | Execute shell command (sandboxed) |
| app_control | 8+ | Open/close applications |

### Security Boundaries

- Tools are categorized by risk level: safe, moderate, dangerous
- Safe tools execute immediately (web_search, list_reminders)
- Moderate tools log and may prompt (read_file, clipboard)
- Dangerous tools always require user confirmation (run_command, app_control)
- Filesystem access scoped to user-approved directories
- Tool execution timeout enforced
- LLM never sees raw credentials
