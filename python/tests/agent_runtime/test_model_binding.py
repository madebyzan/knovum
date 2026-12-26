from __future__ import annotations

import json
from typing import Any

import httpx

from knovum_agent_runtime.contracts.generated.models import AgentModelBinding, AgentModelPurpose, ChatModelProtocol
from knovum_agent_runtime.model_binding import (
    DEFAULT_CLOUD_TIMEOUT_SECONDS,
    DEFAULT_LOCAL_TIMEOUT_SECONDS,
    OUTPUT_LIMIT_PARAMETER,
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
    assert set(OUTPUT_LIMIT_PARAMETER) == set(ChatModelProtocol)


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
    assert request_timeout_seconds(ChatModelProtocol.openai_responses) == DEFAULT_CLOUD_TIMEOUT_SECONDS
    assert request_timeout_seconds(ChatModelProtocol.ollama) == DEFAULT_LOCAL_TIMEOUT_SECONDS
    assert request_timeout_seconds(ChatModelProtocol.openai_chat, 900) == 900
    assert request_timeout_seconds(ChatModelProtocol.openai_chat, 5) == 30
    assert request_timeout_seconds(ChatModelProtocol.anthropic, 99_999) == 3600


def test_anthropic_uses_max_tokens_and_ollama_hides_api_key_from_repr() -> None:
    assert OUTPUT_LIMIT_PARAMETER[ChatModelProtocol.anthropic] == "max_tokens"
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
