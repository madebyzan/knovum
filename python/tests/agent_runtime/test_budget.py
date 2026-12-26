from __future__ import annotations

import asyncio
from types import SimpleNamespace
from typing import Any
from uuid import uuid4

import pytest
from agent_runtime.production_fixtures import LedgerHost
from langchain_core.messages import AIMessage
from langchain_core.outputs import ChatGeneration, Generation, LLMResult

import knovum_agent_runtime.budget as budget_module
from knovum_agent_runtime.budget import ModelBudget
from knovum_agent_runtime.contracts.generated.control import AgentExecutionIdentity
from knovum_agent_runtime.contracts.generated.models import AgentModelPurpose
from knovum_agent_runtime.control import ExecutionContext
from knovum_agent_runtime.transport import wire_value


def _context(peer: Any) -> ExecutionContext:
    return ExecutionContext(
        identity=AgentExecutionIdentity(
            run_id="run-1",
            thread_id="thread-1",
            execution_revision="rev-1",
            control_epoch=0,
        ),
        peer=peer,
        graph=None,  # type: ignore[arg-type]
        projection=None,  # type: ignore[arg-type]
    )


@pytest.mark.parametrize(
    "generations",
    [
        [],
        [[]],
        [[Generation(text="non-chat")]],
    ],
)
def test_on_llm_end_handles_empty_or_non_chat_generations_without_index_error(
    monkeypatch: pytest.MonkeyPatch, generations: list[list[Generation]]
) -> None:
    async def run() -> None:
        host = LedgerHost()
        context = _context(host)
        run_id = uuid4()
        context.admitted_requests[str(run_id)] = ""
        monkeypatch.setattr(budget_module, "get_runtime", lambda: SimpleNamespace(context=context))

        budget = ModelBudget(AgentModelPurpose.main)
        await budget.on_llm_end(LLMResult(generations=generations), run_id=run_id)

        completions = [params for method, params in host.calls if method == "agentRuntime.completeModel"]
        assert len(completions) == 1
        assert completions[0]["requestId"] == str(run_id)
        assert completions[0]["inputTokens"] is None
        assert completions[0]["outputTokens"] is None
        assert completions[0]["messageId"] is None
        assert str(run_id) not in context.admitted_requests
        assert context.completed_requests[""] == [str(run_id)]

    asyncio.run(run())


def test_on_llm_end_ignores_missing_admitted_request_id(monkeypatch: pytest.MonkeyPatch) -> None:
    async def run() -> None:
        host = LedgerHost()
        context = _context(host)
        run_id = uuid4()
        monkeypatch.setattr(budget_module, "get_runtime", lambda: SimpleNamespace(context=context))

        budget = ModelBudget(AgentModelPurpose.main)
        message = AIMessage(
            id="msg-1",
            content="ok",
            usage_metadata={"input_tokens": 3, "output_tokens": 2, "total_tokens": 5},
        )
        await budget.on_llm_end(LLMResult(generations=[[ChatGeneration(message=message)]]), run_id=run_id)

        completions = [params for method, params in host.calls if method == "agentRuntime.completeModel"]
        assert len(completions) == 1
        assert completions[0]["inputTokens"] == 3
        assert completions[0]["outputTokens"] == 2
        assert completions[0]["messageId"] == "msg-1"
        assert context.completed_requests == {}

    asyncio.run(run())


def test_on_llm_error_pops_request_safely_and_shields_fail_model_during_cancellation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def run() -> None:
        fail_started = asyncio.Event()
        release_fail = asyncio.Event()
        delivered: list[tuple[str, Any]] = []

        class SlowFailPeer:
            async def request(self, method: str, params: Any) -> Any:
                fail_started.set()
                await release_fail.wait()
                delivered.append((method, wire_value(params)))
                return None

        context = _context(SlowFailPeer())
        run_id = uuid4()
        unknown_id = uuid4()
        context.admitted_requests[str(run_id)] = ""
        monkeypatch.setattr(budget_module, "get_runtime", lambda: SimpleNamespace(context=context))

        budget = ModelBudget(AgentModelPurpose.main)
        # Missing request_id is a safe no-op.
        await budget.on_llm_error(RuntimeError("boom"), run_id=unknown_id)
        assert delivered == []

        task = asyncio.create_task(budget.on_llm_error(asyncio.CancelledError("cancelled"), run_id=run_id))
        await fail_started.wait()
        assert str(run_id) not in context.admitted_requests

        # Cancel the outer task while failModel is still in flight: shielding lets failModel finish.
        task.cancel()
        await asyncio.sleep(0)
        release_fail.set()
        with pytest.raises(asyncio.CancelledError):
            await task

        assert len(delivered) == 1
        assert delivered[0][0] == "agentRuntime.failModel"
        assert delivered[0][1]["requestId"] == str(run_id)

    asyncio.run(run())


def test_on_llm_error_timeout_does_not_mask_original_error(monkeypatch: pytest.MonkeyPatch) -> None:
    async def run() -> None:
        class HangingPeer:
            async def request(self, _method: str, _params: Any) -> Any:
                await asyncio.Future()

        context = _context(HangingPeer())
        run_id = uuid4()
        context.admitted_requests[str(run_id)] = ""
        monkeypatch.setattr(budget_module, "get_runtime", lambda: SimpleNamespace(context=context))
        monkeypatch.setattr(budget_module, "FAIL_MODEL_TIMEOUT_SECONDS", 0.02)

        budget = ModelBudget(AgentModelPurpose.main)
        await budget.on_llm_error(RuntimeError("provider-error"), run_id=run_id)
        assert str(run_id) not in context.admitted_requests

    asyncio.run(run())
