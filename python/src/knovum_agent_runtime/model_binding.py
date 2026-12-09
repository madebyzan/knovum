from __future__ import annotations

from typing import Any

import httpx
from langchain_core.language_models import BaseChatModel
from pydantic import SecretStr

from knovum_agent_runtime.budget import ModelBudget
from knovum_agent_runtime.contracts.generated.models import AgentModelBinding, AgentModelPurpose, ChatModelProtocol

DEFAULT_CLOUD_TIMEOUT_SECONDS = 300
DEFAULT_LOCAL_TIMEOUT_SECONDS = 600
MIN_TIMEOUT_SECONDS = 30
MAX_TIMEOUT_SECONDS = 3600

_SHARED_HTTP_CLIENTS: dict[int, httpx.AsyncClient] = {}


def _shared_async_client(timeout: int) -> httpx.AsyncClient:
    """Reuses keep-alive TCP/TLS connection pools across turns for the same timeout bucket."""
    client = _SHARED_HTTP_CLIENTS.get(timeout)
    if client is None or client.is_closed:
        client = httpx.AsyncClient(timeout=timeout)
        _SHARED_HTTP_CLIENTS[timeout] = client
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


# Each client's own name for the per-request output limit. It is set only when the limit is
# published: an explicit `None` would override a client's default (Anthropic requires one).
OUTPUT_LIMIT_PARAMETER = {
    ChatModelProtocol.open_ai_chat: "max_completion_tokens",
    ChatModelProtocol.open_ai_responses: "max_completion_tokens",
    ChatModelProtocol.anthropic: "max_tokens_to_sample",
    ChatModelProtocol.gemini: "max_tokens",
    ChatModelProtocol.ollama: "num_predict",
    ChatModelProtocol.deep_seek: "max_tokens",
    ChatModelProtocol.groq: "max_tokens",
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
    callbacks = [ModelBudget(purpose)]
    parameters: dict[str, Any] = {
        "model": binding.model,
        "temperature": binding.temperature,
        "callbacks": callbacks,
        "profile": model_profile(binding),
        "tags": [f"knovum:model:{purpose.value}"],
    }
    if binding.protocol != ChatModelProtocol.ollama:
        parameters["api_key"] = SecretStr(binding.api_key) if binding.api_key is not None else None
    if binding.max_output_tokens is not None:
        parameters[OUTPUT_LIMIT_PARAMETER[binding.protocol]] = binding.max_output_tokens
    timeout = request_timeout_seconds(binding.protocol, binding.request_timeout_seconds)
    match binding.protocol:
        case ChatModelProtocol.open_ai_chat | ChatModelProtocol.open_ai_responses:
            from langchain_openai import ChatOpenAI

            return ChatOpenAI(
                **parameters,
                base_url=binding.base_url,
                timeout=timeout,
                http_async_client=_shared_async_client(timeout),
                max_retries=0,
                stream_usage=True,
                use_responses_api=binding.protocol == ChatModelProtocol.open_ai_responses,
                use_previous_response_id=False,
                store=False if binding.protocol == ChatModelProtocol.open_ai_responses else None,
                include=["reasoning.encrypted_content"]
                if binding.protocol == ChatModelProtocol.open_ai_responses
                else None,
            )
        case ChatModelProtocol.anthropic:
            from langchain_anthropic import ChatAnthropic

            return ChatAnthropic(
                **parameters,
                base_url=binding.base_url,
                timeout=timeout,
                http_async_client=_shared_async_client(timeout),
                max_retries=0,
            )
        case ChatModelProtocol.gemini:
            from langchain_google_genai import ChatGoogleGenerativeAI

            return ChatGoogleGenerativeAI(
                **parameters,
                base_url=binding.base_url,
                api_version=binding.api_version,
                timeout=timeout,
                # Google counts the initial request in attempts; zero enables defaults.
                max_retries=1,
                vertexai=False,
            )
        case ChatModelProtocol.ollama:
            from langchain_ollama import ChatOllama

            return ChatOllama(
                **parameters,
                base_url=binding.base_url,
                client_kwargs={
                    "timeout": timeout,
                    **({"headers": {"Authorization": f"Bearer {binding.api_key}"}} if binding.api_key else {}),
                },
            )
        case ChatModelProtocol.deep_seek:
            from langchain_deepseek import ChatDeepSeek

            return ChatDeepSeek(
                **parameters,
                base_url=binding.base_url,
                timeout=timeout,
                http_async_client=_shared_async_client(timeout),
                max_retries=0,
            )
        case ChatModelProtocol.groq:
            from langchain_groq import ChatGroq

            return ChatGroq(
                **parameters,
                base_url=binding.base_url,
                timeout=timeout,
                http_async_client=_shared_async_client(timeout),
                max_retries=0,
            )
    raise ValueError("agent-runtime-model-protocol-unsupported")
