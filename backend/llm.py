"""
LLM Engine - Ollama integration with cloud API fallback.

Supports any OpenAI-compatible API (OpenAI, OpenRouter, Groq, DeepSeek, Together, etc.)
Set SALIERI_LLM_PROVIDER=openai and configure API key + base URL.

Environment variables:
  SALIERI_LLM_PROVIDER  - "ollama" (default) or "openai"
  SALIERI_LLM_MODEL     - Model name (default: llama3.2:3b for ollama, gpt-4o-mini for openai)
  OPENAI_API_KEY        - API key for OpenAI-compatible providers
  OPENAI_BASE_URL       - Base URL for OpenAI-compatible providers (optional)
  OLLAMA_HOST           - Ollama host (default: http://localhost:11434)
"""

import json
import os
import logging
from typing import AsyncIterator

logger = logging.getLogger("salieri.llm")


TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "set_reminder",
            "description": "Create a reminder for the user.",
            "parameters": {
                "type": "object",
                "properties": {
                    "message": {"type": "string"},
                    "fire_at": {"type": "string", "description": "Natural or ISO time"},
                    "recurring": {
                        "type": ["string", "null"],
                        "enum": ["daily", "weekdays", "weekly", None],
                    },
                },
                "required": ["message", "fire_at"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_reminders",
            "description": "List pending reminders.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "cancel_reminder",
            "description": "Cancel reminders by id or message text.",
            "parameters": {
                "type": "object",
                "properties": {"query": {"type": "string"}},
                "required": ["query"],
            },
        },
    },
]


from usage import measured, measured_stream, record_usage


class LLMUnavailableError(RuntimeError):
    """
    Raised when the LLM engine has no usable client.

    Carries a message written for the end user (missing API key, missing
    package, unknown provider) so the server can forward it straight to the UI.
    """


class LLMEngine:
    """LLM interface with Ollama local-first, any OpenAI-compatible API as option."""

    def __init__(self, settings: dict | None = None):
        """Configure from a settings dict when provided, else from env vars.

        Passing settings lets the app reconfigure the provider/base URL/model at
        runtime from the Settings panel without restarting the backend.
        """
        s = settings or {}

        self.provider = s.get("provider") or os.getenv("SALIERI_LLM_PROVIDER", "ollama")
        self.ollama_host = (
            s.get("ollama_host")
            or os.getenv("OLLAMA_HOST", "http://localhost:11434")
        )
        self.api_key = s.get("api_key", os.getenv("OPENAI_API_KEY", ""))
        self.base_url = s.get("base_url", os.getenv("OPENAI_BASE_URL", "")) or "https://api.openai.com/v1"

        default_model = "gpt-4o-mini" if self.provider == "openai" else "llama3.2:3b"
        self.model = s.get("model") or os.getenv("SALIERI_LLM_MODEL", default_model)

        self._client = None
        # When the client cannot be built, this holds a human-readable reason
        # that is surfaced to the UI instead of crashing the connection.
        self.init_error: str | None = None
        self._initialized = False
        self.stream_tools = True

    def _ensure_client(self):
        # A local command or a Local Only session needs no provider SDK.
        if not self._initialized:
            self._init_client()
            self._initialized = True

    @property
    def is_ready(self) -> bool:
        """True when the engine has a usable client and can serve requests."""
        self._ensure_client()
        return self._client is not None and self.init_error is None

    def _init_client(self):
        """
        Initialize the appropriate client based on provider.

        Never raises: a failure here is recorded in ``self.init_error`` so the
        server can keep running and report a helpful message to the user
        (matching how the memory/STT/TTS subsystems degrade gracefully).
        """
        self.init_error = None

        if self.provider == "ollama":
            try:
                import ollama
                self._client = ollama.AsyncClient(host=self.ollama_host)
                logger.info(f"LLM: Ollama client initialized (model: {self.model})")
            except ImportError:
                self._client = None
                self.init_error = (
                    "The 'ollama' package is not installed. "
                    "Run: pip install ollama  (or switch provider to 'openai' in Settings)."
                )
                logger.warning("LLM unavailable: %s", self.init_error)
            except Exception as e:
                self._client = None
                self.init_error = f"Could not initialize Ollama client: {e}"
                logger.warning("LLM unavailable: %s", self.init_error)

        elif self.provider == "openai":
            try:
                from openai import AsyncOpenAI
            except ImportError:
                self._client = None
                self.init_error = (
                    "The 'openai' package is not installed. "
                    "Run: pip install -r backend/requirements.txt"
                )
                logger.warning("LLM unavailable: %s", self.init_error)
                return

            if not self.api_key:
                self._client = None
                self.init_error = (
                    "No API key configured. Open Settings and add your API key, "
                    "or set OPENAI_API_KEY in backend/.env"
                )
                logger.warning("LLM unavailable: %s", self.init_error)
                return

            try:
                kwargs = {"api_key": self.api_key, "timeout": 45.0, "max_retries": 0}
                if self.base_url:
                    kwargs["base_url"] = self.base_url
                    logger.info(
                        f"LLM: OpenAI-compatible client -> {self.base_url} "
                        f"(model: {self.model})"
                    )
                else:
                    logger.info(
                        f"LLM: OpenAI client initialized (model: {self.model})"
                    )
                self._client = AsyncOpenAI(**kwargs)
            except Exception as e:
                self._client = None
                self.init_error = f"Could not initialize the API client: {e}"
                logger.warning("LLM unavailable: %s", self.init_error)

        else:
            self._client = None
            self.init_error = (
                f"Unknown LLM provider '{self.provider}'. "
                "Expected 'ollama' or 'openai'."
            )
            logger.warning("LLM unavailable: %s", self.init_error)

    def _guard_ready(self):
        """
        Raise a clear, user-facing error when the engine isn't usable.

        Without this, an un-initialized 'openai' provider would silently fall
        through to the Ollama HTTP fallback and surface a misleading
        "connection refused to localhost:11434" instead of the real cause.
        """
        self._ensure_client()
        if self.init_error:
            raise LLMUnavailableError(self.init_error)

    @measured
    async def chat(self, messages: list[dict]) -> str:
        """Generate a complete response from a message array (non-streaming)."""
        self._guard_ready()

        if self.provider == "ollama" and self._client:
            response = await self._client.chat(
                model=self.model,
                messages=messages,
            )
            record_usage(response)
            return response["message"]["content"]

        elif self.provider == "openai" and self._client:
            response = await self._client.chat.completions.create(
                model=self.model,
                messages=messages,
                temperature=0.8,
                max_tokens=1024,
            )
            record_usage(response)
            return response.choices[0].message.content or ""

        else:
            return await self._http_generate(messages)

    async def _stream_packets(self, create, options):
        # Some clients report HTTP errors only when iteration starts.
        started = False
        while True:
            try:
                stream = await create(**options)
                async for packet in stream:
                    started = True
                    yield packet
                return
            except Exception as exc:
                if started or (getattr(exc, "status_code", None) not in (400, 422)
                               and not isinstance(exc, TypeError)):
                    raise
                detail = str(exc).lower()
                if "stream_options" in options and ("stream_options" in detail or "include_usage" in detail):
                    options.pop("stream_options")
                elif "tools" in options and "tool" in detail and any(
                        reason in detail for reason in ("unsupported", "not support", "unexpected keyword",
                                                       "doesn't support", "not available",
                                                       "not allowed", "not permitted", "unknown parameter")):
                    options.pop("tools")
                    self.stream_tools = False
                else:
                    raise

    @measured_stream
    async def chat_stream(self, messages: list[dict], *, tools=None, tool_calls=None) -> AsyncIterator[str]:
        """Stream prose as usual. Publish structured calls only after a complete stream."""
        self._guard_ready()
        options = dict(model=self.model, messages=messages, stream=True)
        if tools and self.stream_tools and tool_calls is not None:
            options["tools"] = tools

        if self.provider == "ollama" and self._client:
            stream = self._stream_packets(self._client.chat, options)
            pending = []
            complete = False
            async for chunk in stream:
                record_usage(chunk)
                message = chunk.get("message", {})
                content = message.get("content", "")
                if "tools" in options:
                    for call in message.get("tool_calls") or []:
                        fn = call.get("function") or {}
                        pending.append({"name": fn.get("name"), "arguments": fn.get("arguments")})
                    complete = chunk.get("done") and chunk.get("done_reason") not in ("length", "error")
                if content:
                    yield content
            if complete and pending:
                tool_calls.extend(pending)

        elif self.provider == "openai" and self._client:
            create = self._client.chat.completions.create
            options.update(temperature=0.8, max_tokens=1024, stream_options={"include_usage": True})
            stream = self._stream_packets(create, options)
            fragments = {}
            finish = None
            async for chunk in stream:
                record_usage(chunk)
                if not chunk.choices:
                    # Some OpenAI-compatible providers emit a final usage-only
                    # chunk with an empty choices array — skip it.
                    continue
                choice = chunk.choices[0]
                delta = choice.delta
                if "tools" in options:
                    finish = getattr(choice, "finish_reason", None) or finish
                    for part in getattr(delta, "tool_calls", None) or []:
                        call = fragments.setdefault(part.index, {"name": "", "arguments": ""})
                        if part.function:
                            call["name"] += part.function.name or ""
                            call["arguments"] += part.function.arguments or ""
                if delta.content:
                    yield delta.content
            if finish in ("tool_calls", "stop") and fragments:
                for call in fragments.values():
                    try:
                        call["arguments"] = json.loads(call["arguments"])
                    except (ValueError, RecursionError):
                        call["arguments"] = None
                    tool_calls.append(call)

        else:
            result = await self._http_generate(messages)
            yield result

    async def _http_generate(self, messages: list[dict]) -> str:
        """Fallback: use Ollama HTTP API with aiohttp."""
        import aiohttp
        url = f"{self.ollama_host}/api/chat"
        payload = {
            "model": self.model,
            "messages": messages,
            "stream": False,
        }
        async with aiohttp.ClientSession() as session:
            async with session.post(url, json=payload) as resp:
                data = await resp.json()
                record_usage(data)
                return data.get("message", {}).get("content", "")

    @measured
    async def chat_with_tools(self, messages: list[dict], tools: list[dict]) -> dict:
        """Chat with function-calling support.  Returns a dict with:
            - content: str (text response, may be empty if tool call)
            - tool_calls: list[dict] (each with id, name, arguments)

        Falls back to a plain chat() when the provider does not support
        function calling or no tools are provided.
        """
        self._guard_ready()

        if not tools:
            text = await self.chat(messages)
            return {"content": text, "tool_calls": []}

        if self.provider == "openai" and self._client:
            response = await self._client.chat.completions.create(
                model=self.model,
                messages=messages,
                tools=tools,
                tool_choice="auto",
                temperature=0.8,
                max_tokens=1024,
            )
            record_usage(response)
            msg = response.choices[0].message
            tool_calls = []
            if msg.tool_calls:
                import json
                for tc in msg.tool_calls:
                    try:
                        args = json.loads(tc.function.arguments)
                    except (json.JSONDecodeError, TypeError):
                        args = {}
                    tool_calls.append({
                        "id": tc.id,
                        "name": tc.function.name,
                        "arguments": args,
                    })
            return {"content": msg.content or "", "tool_calls": tool_calls}

        elif self.provider == "ollama" and self._client:
            response = await self._client.chat(
                model=self.model,
                messages=messages,
                tools=tools,
            )
            record_usage(response)
            msg = response.get("message", {})
            tool_calls = []
            for tc in msg.get("tool_calls") or []:
                fn = tc.get("function", {})
                tool_calls.append({
                    "id": tc.get("id", ""),
                    "name": fn.get("name", ""),
                    "arguments": fn.get("arguments", {}),
                })
            return {"content": msg.get("content", ""), "tool_calls": tool_calls}

        else:
            text = await self._http_generate(messages)
            return {"content": text, "tool_calls": []}

    async def list_models(self) -> list[str]:
        """Fetch available model names from the configured provider.

        Returns an empty list if the endpoint can't be reached, so the UI can
        fall back to free-text model entry instead of blocking the user.
        """
        self._ensure_client()
        try:
            if self.provider == "openai":
                if not self._client:
                    return []
                resp = await self._client.models.list()
                return sorted(m.id for m in resp.data)

            import aiohttp
            url = f"{self.ollama_host}/api/tags"
            async with aiohttp.ClientSession() as session:
                async with session.get(url, timeout=aiohttp.ClientTimeout(total=10)) as r:
                    if r.status != 200:
                        return []
                    data = await r.json()
                    return sorted(
                        m.get("name", "") for m in data.get("models", []) if m.get("name")
                    )
        except Exception as e:
            logger.warning(f"Could not list models: {e}")
            return []

    async def check_health(self) -> bool:
        """Check if the LLM is available."""
        self._ensure_client()
        if self.init_error:
            return False

        if self.provider == "openai" and self._client:
            return True

        try:
            import aiohttp
            url = f"{self.ollama_host}/api/tags"
            async with aiohttp.ClientSession() as session:
                async with session.get(url) as resp:
                    return resp.status == 200
        except Exception:
            return False
