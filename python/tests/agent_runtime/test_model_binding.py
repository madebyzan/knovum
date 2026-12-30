from __future__ import annotations

import asyncio
import json
import threading
from typing import Any

import httpx

from knovum_agent_runtime.contracts.generated.models import AgentModelBinding, AgentModelPurpose, TextModelProtocol
from knovum_agent_runtime.model_binding import (
    DEFAULT_CLOUD_TIMEOUT_SECONDS,
    DEFAULT_LOCAL_TIMEOUT_SECONDS,
    OUTPUT_LIMIT_PARAMETER,
    _shared_http_client,
    close_shared_http_clients,
    close_tracked_model_clients,
    create_model,
    request_timeout_seconds,
)


def binding(protocol: str, model: str, **limits: int) -> AgentModelBinding:
    value: dict[str, Any] = {
        "protocol": protocol,
        "model": model,
        "baseUrl": "https://provider.test/v1",
        "apiVersion": None,
        "apiKey": "test-only",
        "temperature": 0.0,
        **limits,
    }
    return AgentModelBinding.model_validate_json(json.dumps(value))


def test_every_protocol_names_its_output_limit() -> None:
    assert set(OUTPUT_LIMIT_PARAMETER) == set(TextModelProtocol)


def test_published_limits_are_the_model_profile_as_advertised() -> None:
    model = create_model(
        binding("openai_chat", "qwen-plus", maxInputTokens=1_000_000, maxOutputTokens=32_768), AgentModelPurpose.main
    )
    # The harness reserves output itself; the profile carries the advertised input limit untouched.
    assert model.profile == {"max_input_tokens": 1_000_000, "max_output_tokens": 32_768}
    assert model.max_tokens == 32_768


def test_unknown_limits_leave_each_client_its_own_profile_and_default() -> None:
    unknown = create_model(binding("openai_chat", "unlisted-model"), AgentModelPurpose.main)
    assert unknown.profile is None
    assert unknown.max_tokens is None
    bundled = create_model(binding("openai_chat", "gpt-4o"), AgentModelPurpose.main)
    assert bundled.profile is not None and bundled.profile["max_input_tokens"] > 0
    anthropic = create_model(binding("anthropic", "unlisted-model"), AgentModelPurpose.main)
    assert isinstance(anthropic.max_tokens, int) and anthropic.max_tokens > 0


def test_request_timeout_supports_reasoning_models_local_ollama_and_binding_override() -> None:
    assert request_timeout_seconds(TextModelProtocol.openai_responses) == DEFAULT_CLOUD_TIMEOUT_SECONDS
    assert request_timeout_seconds(TextModelProtocol.ollama) == DEFAULT_LOCAL_TIMEOUT_SECONDS
    assert request_timeout_seconds(TextModelProtocol.openai_chat, 900) == 900
    assert request_timeout_seconds(TextModelProtocol.openai_chat, 5) == 30
    assert request_timeout_seconds(TextModelProtocol.anthropic, 99_999) == 3600


def test_anthropic_uses_max_tokens_and_ollama_hides_api_key_from_repr() -> None:
    assert OUTPUT_LIMIT_PARAMETER[TextModelProtocol.anthropic] == "max_tokens"
    anthropic = create_model(
        binding("anthropic", "claude-3-5-sonnet-latest", maxOutputTokens=2048),
        AgentModelPurpose.main,
    )
    assert anthropic.max_tokens == 2048

    ollama_binding = AgentModelBinding.model_validate_json(
        json.dumps(
            {
                "protocol": "ollama",
                "model": "llama3.2",
                "baseUrl": "http://localhost:11434",
                "apiVersion": None,
                "apiKey": "ollama-secret-token",
                "temperature": 0.0,
            }
        )
    )
    ollama_model = create_model(ollama_binding, AgentModelPurpose.main)
    assert "ollama-secret-token" not in repr(ollama_model)
    assert "ollama-secret-token" not in str(ollama_model)
    assert "headers" not in (ollama_model.client_kwargs or {})
    auth = (ollama_model.client_kwargs or {})["auth"]
    assert isinstance(auth, httpx.Auth)
    request = httpx.Request("POST", "http://localhost:11434/api/chat")
    signed = next(auth.auth_flow(request))
    assert signed.headers["Authorization"] == "Bearer ollama-secret-token"


def test_shared_http_clients_are_isolated_per_event_loop_and_close_independently() -> None:
    worker_ready = threading.Event()
    worker_finish = threading.Event()
    worker_client_holder: list[httpx.AsyncClient] = []
    worker_error: list[BaseException] = []

    def worker_thread() -> None:
        async def worker_loop() -> None:
            client = _shared_http_client(DEFAULT_CLOUD_TIMEOUT_SECONDS)
            worker_client_holder.append(client)
            worker_ready.set()
            await asyncio.to_thread(worker_finish.wait)
            assert not client.is_closed
            await close_shared_http_clients()
            assert client.is_closed

        try:
            asyncio.run(worker_loop())
        except BaseException as error:  # pragma: no cover - surfaced below
            worker_error.append(error)
            worker_ready.set()

    async def main_loop() -> None:
        thread = threading.Thread(target=worker_thread, daemon=True)
        thread.start()
        try:
            assert await asyncio.to_thread(worker_ready.wait, 5)
            main_client = _shared_http_client(DEFAULT_CLOUD_TIMEOUT_SECONDS)
            other_client = worker_client_holder[0]
            assert main_client is not other_client
            assert _shared_http_client(DEFAULT_CLOUD_TIMEOUT_SECONDS) is main_client

            await close_shared_http_clients()
            assert main_client.is_closed
            assert not other_client.is_closed
        finally:
            worker_finish.set()
            await asyncio.to_thread(thread.join, 5)

    asyncio.run(main_loop())
    assert worker_error == []


def test_ollama_and_gemini_clients_are_tracked_and_closed_without_leaking() -> None:
    async def run() -> None:
        openai_model = create_model(binding("openai_chat", "gpt-4o"), AgentModelPurpose.main)
        openai_client = openai_model.http_async_client
        assert isinstance(openai_client, httpx.AsyncClient)
        assert not openai_client.is_closed

        ollama_model = create_model(
            AgentModelBinding.model_validate_json(
                json.dumps(
                    {
                        "protocol": "ollama",
                        "model": "llama3.2",
                        "baseUrl": "http://localhost:11434",
                        "apiVersion": None,
                        "apiKey": None,
                        "temperature": 0.0,
                    }
                )
            ),
            AgentModelPurpose.main,
        )
        gemini_model = create_model(
            binding("gemini", "gemini-2.0-flash"),
            AgentModelPurpose.main,
        )

        ollama_async_httpx = ollama_model._async_client._client
        ollama_sync_httpx = ollama_model._client._client
        gemini_async_httpx = gemini_model.client._api_client._async_httpx_client
        gemini_sync_httpx = gemini_model.client._api_client._httpx_client
        assert not ollama_async_httpx.is_closed
        assert not ollama_sync_httpx.is_closed
        assert not gemini_async_httpx.is_closed
        assert not gemini_sync_httpx.is_closed

        # Per-turn cleanup closes unpooled Ollama/Gemini clients while preserving the pooled OpenAI client.
        await close_tracked_model_clients()
        assert ollama_async_httpx.is_closed
        assert ollama_sync_httpx.is_closed
        assert gemini_async_httpx.is_closed
        assert gemini_sync_httpx.is_closed
        assert not openai_client.is_closed

        # Shutdown cleanup closes the pooled OpenAI client as well.
        await close_shared_http_clients()
        assert openai_client.is_closed

    asyncio.run(run())
