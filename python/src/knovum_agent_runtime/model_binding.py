from __future__ import annotations

from collections.abc import Generator
from typing import Any, cast

import httpx
from langchain.chat_models import init_chat_model
from langchain_core.language_models import BaseChatModel
from pydantic import SecretStr

from knovum_agent_runtime.budget import ModelBudget
from knovum_agent_runtime.contracts.generated.models import AgentModelBinding, AgentModelPurpose, ChatModelProtocol

DEFAULT_CLOUD_TIMEOUT_SECONDS = 300
DEFAULT_LOCAL_TIMEOUT_SECONDS = 600
MIN_TIMEOUT_SECONDS = 30
MAX_TIMEOUT_SECONDS = 3600

_SHARED_HTTP_CLIENTS: dict[int, httpx.AsyncClient] = {}


def _shared_http_client(timeout_seconds: int) -> httpx.AsyncClient:
    """Reuses keep-alive TCP/TLS connection pools across turns for the same timeout bucket."""
    client = _SHARED_HTTP_CLIENTS.get(timeout_seconds)
    if client is None or client.is_closed:
        client = httpx.AsyncClient(timeout=timeout_seconds)
        _SHARED_HTTP_CLIENTS[timeout_seconds] = client
    return client


async def close_shared_http_clients() -> None:
    """Closes all pooled provider HTTP clients on runtime shutdown."""
    clients = list(_SHARED_HTTP_CLIENTS.values())
    _SHARED_HTTP_CLIENTS.clear()
    for client in clients:
        if not client.is_closed:
            await client.aclose()


def request_timeout_seconds(protocol: ChatModelProtocol, configured: int | None = None) -> int:
    """Per-request timeout generous enough for reasoning models and local CPU/GPU Ollama."""
    if configured is not None:
        return max(MIN_TIMEOUT_SECONDS, min(MAX_TIMEOUT_SECONDS, configured))
    return DEFAULT_LOCAL_TIMEOUT_SECONDS if protocol == ChatModelProtocol.ollama else DEFAULT_CLOUD_TIMEOUT_SECONDS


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
    ChatModelProtocol.openai_chat: "max_completion_tokens",
    ChatModelProtocol.openai_responses: "max_completion_tokens",
    ChatModelProtocol.anthropic: "max_tokens",
    ChatModelProtocol.gemini: "max_tokens",
    ChatModelProtocol.ollama: "num_predict",
}

MODEL_PROVIDERS = {
    ChatModelProtocol.openai_chat: "openai",
    ChatModelProtocol.openai_responses: "openai",
    ChatModelProtocol.anthropic: "anthropic",
    ChatModelProtocol.gemini: "google_genai",
    ChatModelProtocol.ollama: "ollama",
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
    if binding.protocol == ChatModelProtocol.ollama:
        client_kwargs: dict[str, Any] = {"timeout": timeout_seconds}
        if binding.api_key:
            client_kwargs["auth"] = _BearerAuth(SecretStr(binding.api_key))
        parameters["client_kwargs"] = client_kwargs
    else:
        parameters["api_key"] = SecretStr(binding.api_key) if binding.api_key is not None else None
        parameters["timeout"] = timeout_seconds
        if binding.protocol == ChatModelProtocol.gemini:
            parameters["api_version"] = binding.api_version
            # Google counts the initial request in attempts; zero enables defaults.
            parameters["max_retries"] = 1
            parameters["vertexai"] = False
        else:
            parameters["http_async_client"] = _shared_http_client(timeout_seconds)
            parameters["max_retries"] = 0
            if binding.protocol in (ChatModelProtocol.openai_chat, ChatModelProtocol.openai_responses):
                responses = binding.protocol == ChatModelProtocol.openai_responses
                parameters["stream_usage"] = True
                parameters["use_responses_api"] = responses
                parameters["use_previous_response_id"] = False
                parameters["store"] = False if responses else None
                parameters["include"] = ["reasoning.encrypted_content"] if responses else None
    return cast(BaseChatModel, init_chat_model(binding.model, model_provider=provider, **parameters))
