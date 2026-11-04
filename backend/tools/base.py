"""
Tool base class and registry for Salieri's agent architecture.

Tools are registered by name and expose their JSON Schema to the LLM via
the function-calling protocol.  The ToolRegistry manages registration,
schema export, and execution dispatch.

Security: each tool declares a risk level.  Safe tools execute immediately.
Moderate tools are logged.  Dangerous tools require user confirmation
(not yet implemented — placeholder for Stage 8+).
"""

import asyncio
import logging
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Optional

logger = logging.getLogger("salieri.tools")


class RiskLevel(Enum):
    """How dangerous is this tool?"""
    SAFE = "safe"            # execute immediately (list_reminders, web_search)
    MODERATE = "moderate"    # log and may prompt (read_file, clipboard)
    DANGEROUS = "dangerous"  # always require user confirmation (run_command)


@dataclass
class ToolResult:
    """Result of a tool execution."""
    success: bool
    output: str
    data: dict = field(default_factory=dict)


class Tool(ABC):
    """Abstract base class for all tools.

    Subclasses must define:
        name         — unique identifier (used in function-calling protocol)
        description  — human-readable description for the LLM
        parameters   — JSON Schema dict for the parameters
        risk         — RiskLevel enum value

    And implement:
        execute(params) — async method that performs the action
    """

    name: str
    description: str
    parameters: dict
    risk: RiskLevel = RiskLevel.SAFE

    @abstractmethod
    async def execute(self, params: dict) -> ToolResult:
        """Execute the tool with the given parameters."""
        ...

    def schema(self) -> dict:
        """Return the OpenAI function-calling schema for this tool."""
        return {
            "type": "function",
            "function": {
                "name": self.name,
                "description": self.description,
                "parameters": self.parameters,
            },
        }


class ToolRegistry:
    """Registry of available tools.

    Tools are registered by name and can be looked up for execution.
    The registry exports all tool schemas for the LLM function-calling API.
    """

    def __init__(self) -> None:
        self._tools: dict[str, Tool] = {}

    def register(self, tool: Tool) -> None:
        """Register a tool.  Overwrites any existing tool with the same name."""
        self._tools[tool.name] = tool
        logger.info("Registered tool: %s (%s)", tool.name, tool.risk.value)

    def get(self, name: str) -> Optional[Tool]:
        """Look up a tool by name."""
        return self._tools.get(name)

    def list_tools(self) -> list[Tool]:
        """Return all registered tools."""
        return list(self._tools.values())

    def schemas(self) -> list[dict]:
        """Export all tool schemas for the LLM function-calling protocol."""
        return [tool.schema() for tool in self._tools.values()]

    async def execute(self, name: str, params: dict) -> ToolResult:
        """Execute a tool by name with the given parameters.

        Returns a ToolResult.  If the tool is not found, returns a failure
        result.  Execution is bounded by a 30-second timeout.
        """
        tool = self._tools.get(name)
        if not tool:
            return ToolResult(success=False, output=f"Unknown tool: {name}")

        if tool.risk == RiskLevel.DANGEROUS:
            logger.warning("Dangerous tool called: %s (auto-deny for now)", name)
            return ToolResult(
                success=False,
                output=f"Tool '{name}' requires user confirmation (not yet implemented).",
            )

        if tool.risk == RiskLevel.MODERATE:
            logger.info("Moderate-risk tool called: %s params=%s", name, params)

        try:
            result = await asyncio.wait_for(tool.execute(params), timeout=30)
            logger.info("Tool %s completed: success=%s", name, result.success)
            return result
        except asyncio.TimeoutError:
            logger.error("Tool %s timed out after 30s", name)
            return ToolResult(success=False, output=f"Tool '{name}' timed out.")
        except Exception as e:
            logger.error("Tool %s failed: %s", name, e)
            return ToolResult(success=False, output=f"Tool '{name}' error: {e}")
