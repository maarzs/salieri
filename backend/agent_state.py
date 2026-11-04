"""
Agent state enum and state manager for Salieri.

Drives the avatar display and UI indicators based on the agent's
current activity mode. The state is emitted through the event bus
and forwarded to the frontend via WebSocket.

States:
    IDLE       - default resting state
    LISTENING  - STT is active, recording audio
    THINKING   - processing user input, LLM generating
    SPEAKING   - TTS audio is playing
    WORKING    - executing a tool
    SLEEPING   - idle for extended period (proactive engine)
"""

from enum import Enum
from events import EventBus, Event


class AgentState(str, Enum):
    IDLE = "idle"
    LISTENING = "listening"
    THINKING = "thinking"
    SPEAKING = "speaking"
    WORKING = "working"
    SLEEPING = "sleeping"


class AgentStateManager:
    """Manages agent state transitions and emits state change events."""

    def __init__(self, bus: EventBus) -> None:
        self._bus = bus
        self._state = AgentState.IDLE

    @property
    def state(self) -> AgentState:
        return self._state

    async def transition(self, new_state: AgentState) -> None:
        """Transition to a new state and emit an event."""
        if new_state == self._state:
            return
        old_state = self._state
        self._state = new_state
        await self._bus.emit(Event(
            type="agent.state_change",
            data={
                "old_state": old_state.value,
                "new_state": new_state.value,
            },
            source="agent_state",
        ))
