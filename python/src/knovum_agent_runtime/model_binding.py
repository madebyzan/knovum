from __future__ import annotations

import asyncio
import weakref
from collections.abc import Awaitable, Callable, Generator
from typing import Any, cast

import httpx
from langchain.chat_models import init_chat_model
from langchain_core.language_models import BaseChatModel
from pydantic import SecretStr

from knovum_agent_runtime.budget import ModelBudget
from knovum_agent_runtime.contracts.generated.models import AgentModelBinding, AgentModelPurpose, TextModelProtocol

DEFAULT_CLOUD_TIMEOUT_SECONDS = 300
DEFAULT_LOCAL_TIMEOUT_SECONDS = 600
MIN_TIMEOUT_SECONDS = 30
MAX_TIMEOUT_SECONDS = 3600

_SHARED_HTTP_CLIENTS: dict[tuple[int, int], httpx.AsyncClient] = {}
_LOOP_REFS: dict[int, weakref.ref[asyncio.AbstractEventLoop]] = {}
_TRACKED_MODEL_CLOSERS: dict[int, list[Callable[[], Awaitable[None]]]] = {}


def _purge_loop_entries(loop_id: int) -> None:
    for key in [key for key in _SHARED_HTTP_CLIENTS if key[0] == loop_id]:
        _SHARED_HTTP_CLIENTS.pop(key, None)
    _TRACKED_MODEL_CLOSERS.pop(loop_id, None)
    _LOOP_REFS.pop(loop_id, None)


def _prune_dead_loops() -> None:
    for loop_id, ref in list(_LOOP_REFS.items()):
        loop = ref()
        if loop is None or loop.is_closed():
            _purge_loop_entries(loop_id)


def _current_loop_id() -> int:
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return 0
    loop_id = id(loop)
    existing = _LOOP_REFS.get(loop_id)
    if existing is None or existing() is not loop:
        _purge_loop_entries(loop_id)
        _LOOP_REFS[loop_id] = weakref.ref(loop)
    return loop_id


def _shared_http_client(timeout_seconds: int) -> httpx.AsyncClient:
    """Reuses keep-alive TCP/TLS connection pools across turns within the same event loop and timeout bucket."""
    key = (_current_loop_id(), timeout_seconds)
    client = _SHARED_HTTP_CLIENTS.get(key)
    if client is None or client.is_closed:
        client = httpx.AsyncClient(timeout=timeout_seconds)
        _SHARED_HTTP_CLIENTS[key] = client
    return client


def _track_model_clients(model: BaseChatModel, protocol: TextModelProtocol) -> None:
    """Tracks unpooled per-model HTTP clients (Ollama/Gemini) so they close cleanly after turns and on shutdown."""
    if protocol == TextModelProtocol.ollama:

        async def close_ollama() -> None:
            async_client = getattr(model, "_async_client", None)
            close_async = getattr(async_client, "close", None)
            if callable(close_async):
                await cast(Callable[[], Awaitable[None]], close_async)()
            sync_client = getattr(model, "_client", None)
            close_sync = getattr(sync_client, "close", None)
            if callable(close_sync):
                cast(Callable[[], None], close_sync)()

        _TRACKED_MODEL_CLOSERS.setdefault(_current_loop_id(), []).append(close_ollama)
    elif protocol == TextModelProtocol.gemini:

        async def close_gemini() -> None:
            aclose = getattr(model, "aclose", None)
            if callable(aclose):
                await cast(Callable[[], Awaitable[None]], aclose)()

        _TRACKED_MODEL_CLOSERS.setdefault(_current_loop_id(), []).append(close_gemini)


async def close_tracked_model_clients() -> None:
    """Closes tracked per-model Ollama/Gemini HTTP clients owned by the current event loop."""
    loop_ids = {_current_loop_id(), 0}
    closers: list[Callable[[], Awaitable[None]]] = []
    for loop_id in loop_ids:
        closers.extend(_TRACKED_MODEL_CLOSERS.pop(loop_id, []))
    first_error: Exception | None = None
    for closer in closers:
        try:
            await closer()
        except Exception as error:
            if first_error is None:
                first_error = error
    _prune_dead_loops()
    if first_error is not None:
        raise first_error


async def close_shared_http_clients() -> None:
    """Closes all pooled and tracked provider HTTP clients owned by the current event loop."""
    loop_ids = {_current_loop_id(), 0}
    first_error: Exception | None = None
    try:
        await close_tracked_model_clients()
    except Exception as error:
        first_error = error
    keys = [key for key in _SHARED_HTTP_CLIENTS if key[0] in loop_ids]
    clients = [_SHARED_HTTP_CLIENTS.pop(key) for key in keys]
    for client in clients:
        if not client.is_closed:
            try:
                await client.aclose()
            except Exception as error:
                if first_error is None:
                    first_error = error
    _prune_dead_loops()
    if first_error is not None:
        raise first_error


def request_timeout_seconds(protocol: TextModelProtocol, configured: int | None = None) -> int:
    """Per-request timeout generous enough for reasoning models and local CPU/GPU Ollama."""
    if configured is not None:
        return max(MIN_TIMEOUT_SECONDS, min(MAX_TIMEOUT_SECONDS, configured))
    return DEFAULT_LOCAL_TIMEOUT_SECONDS if protocol == TextModelProtocol.ollama else DEFAULT_CLOUD_TIMEOUT_SECONDS


class _BearerAuth(httpx.Auth):
    """Attaches a Bearer token without placing plaintext credentials into client_kwargs or reprs."""

    def __init__(self, api_key: SecretStr) -> None:
        self._api_key = api_key

    def auth_flow(self, request: httpx.Request) -> Generator[httpx.Request, httpx.Response, None]:
        request.headers["Authorization"] = f"Bearer {self._api_key.get_secret_value()}"
        yield request

    def __repr__(self) -> str:
        return "_BearerAuth(***)"


# Each client's own name for the per-request output limit. It is set only when the limit is
# published: an explicit `None` would override a client's default (Anthropic requires one).
OUTPUT_LIMIT_PARAMETER = {
    TextModelProtocol.openai_chat: "max_completion_tokens",
    TextModelProtocol.openai_responses: "max_completion_tokens",
    TextModelProtocol.anthropic: "max_tokens",
    TextModelProtocol.gemini: "max_tokens",
    TextModelProtocol.ollama: "num_predict",
}

MODEL_PROVIDERS = {
    TextModelProtocol.openai_chat: "openai",
    TextModelProtocol.openai_responses: "openai",
    TextModelProtocol.anthropic: "anthropic",
    TextModelProtocol.gemini: "google_genai",
    TextModelProtocol.ollama: "ollama",
}


def model_profile(binding: AgentModelBinding) -> dict[str, int] | None:
    """The host's published limits in LangChain profile terms.

    Without them LangChain resolves the profile it bundles for the model, if any; Deep Agents then
    budgets from whichever profile is present and otherwise compacts on a provider overflow.
    """
    limits = {"max_input_tokens": binding.max_input_tokens, "max_output_tokens": binding.max_output_tokens}
    known = {key: value for key, value in limits.items() if value is not None}
    return known or None


def create_model(binding: AgentModelBinding, purpose: AgentModelPurpose) -> BaseChatModel:
    """Creates a chat model client, lazily importing only the requested provider SDK."""
    provider = MODEL_PROVIDERS.get(binding.protocol)
    if provider is None:
        raise ValueError("agent-runtime-model-protocol-unsupported")
    if not binding.model:
        raise ValueError("agent-runtime-model-missing")
    timeout_seconds = request_timeout_seconds(binding.protocol, binding.request_timeout_seconds)
    parameters: dict[str, Any] = {
        "temperature": binding.temperature,
        "callbacks": [ModelBudget(purpose)],
        "profile": model_profile(binding),
        "tags": [f"knovum:model:{purpose.value}"],
        "base_url": binding.base_url,
    }
    if binding.max_output_tokens is not None:
        parameters[OUTPUT_LIMIT_PARAMETER[binding.protocol]] = binding.max_output_tokens
    if binding.protocol == TextModelProtocol.ollama:
        client_kwargs: dict[str, Any] = {"timeout": timeout_seconds}
        if binding.api_key:
            client_kwargs["auth"] = _BearerAuth(SecretStr(binding.api_key))
        parameters["client_kwargs"] = client_kwargs
    else:
        parameters["api_key"] = SecretStr(binding.api_key) if binding.api_key is not None else None
        parameters["timeout"] = timeout_seconds
        if binding.protocol == TextModelProtocol.gemini:
            parameters["api_version"] = binding.api_version
            # Google counts the initial request in attempts; zero enables defaults.
            parameters["max_retries"] = 1
            parameters["vertexai"] = False
        else:
            parameters["http_async_client"] = _shared_http_client(timeout_seconds)
            parameters["max_retries"] = 0
            if binding.protocol in (TextModelProtocol.openai_chat, TextModelProtocol.openai_responses):
                responses = binding.protocol == TextModelProtocol.openai_responses
                parameters["stream_usage"] = True
                parameters["use_responses_api"] = responses
                parameters["use_previous_response_id"] = False
                parameters["store"] = False if responses else None
                parameters["include"] = ["reasoning.encrypted_content"] if responses else None
    model = cast(BaseChatModel, init_chat_model(binding.model, model_provider=provider, **parameters))
    _track_model_clients(model, binding.protocol)
    return model
