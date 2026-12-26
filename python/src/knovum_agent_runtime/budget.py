from __future__ import annotations

import asyncio
from typing import Any, cast
from uuid import UUID

from langchain_core.callbacks import AsyncCallbackHandler
from langchain_core.messages import AIMessage, BaseMessage
from langchain_core.outputs import ChatGeneration, LLMResult
from langgraph.runtime import get_runtime

from knovum_agent_runtime.contracts.generated.models import (
    AgentModelAdmission,
    AgentModelCompletion,
    AgentModelFailure,
    AgentModelPurpose,
)
from knovum_agent_runtime.control import ExecutionContext, checkpoint_root_namespace

FAIL_MODEL_TIMEOUT_SECONDS = 2.0


class ModelBudget(AsyncCallbackHandler):
    raise_error = True
    run_inline = True

    def __init__(self, purpose: AgentModelPurpose) -> None:
        self.purpose = purpose

    async def on_chat_model_start(
        self,
        serialized: dict[str, Any],
        messages: list[list[BaseMessage]],
        *,
        run_id: UUID,
        metadata: dict[str, Any] | None = None,
        **kwargs: Any,
    ) -> None:
        context = cast(ExecutionContext, get_runtime().context)
        context.check_control_point()
        request_id = str(run_id)
        await context.projection.commit()
        checkpoint_id = context.projection.cursor or await context.checkpoint_id()
        await context.peer.request(
            "agentRuntime.admitModel",
            AgentModelAdmission(
                identity=context.identity,
                request_id=request_id,
                purpose=self.purpose,
                checkpoint_id=checkpoint_id,
                graph_namespace=(metadata or {}).get("langgraph_checkpoint_ns", ""),
            ),
        )
        context.admitted_requests[request_id] = checkpoint_root_namespace(
            (metadata or {}).get("langgraph_checkpoint_ns", "")
        )

    async def on_llm_end(self, response: LLMResult, *, run_id: UUID, **kwargs: Any) -> None:
        context = cast(ExecutionContext, get_runtime().context)
        generation = response.generations[0][0] if response.generations and response.generations[0] else None
        message = (
            generation.message
            if isinstance(generation, ChatGeneration) and isinstance(generation.message, AIMessage)
            else None
        )
        usage = message.usage_metadata if message is not None else None
        request_id = str(run_id)
        await context.peer.request(
            "agentRuntime.completeModel",
            AgentModelCompletion(
                identity=context.identity,
                request_id=request_id,
                input_tokens=usage["input_tokens"] if usage is not None else None,
                output_tokens=usage["output_tokens"] if usage is not None else None,
                message_id=message.id if message is not None else None,
            ),
        )
        namespace = context.admitted_requests.pop(request_id, None)
        if namespace is not None:
            context.completed_requests.setdefault(namespace, []).append(request_id)

    async def on_llm_error(self, error: BaseException, *, run_id: UUID, **kwargs: Any) -> None:
        context = cast(ExecutionContext, get_runtime().context)
        request_id = str(run_id)
        if context.admitted_requests.pop(request_id, None) is None:
            return
        delivery = asyncio.create_task(
            asyncio.wait_for(
                context.peer.request(
                    "agentRuntime.failModel",
                    AgentModelFailure(identity=context.identity, request_id=request_id),
                ),
                timeout=FAIL_MODEL_TIMEOUT_SECONDS,
            )
        )
        delivery.add_done_callback(lambda task: task.exception() if not task.cancelled() else None)
        try:
            await asyncio.shield(delivery)
        except asyncio.CancelledError:
            try:
                await delivery
            except (Exception, asyncio.CancelledError):
                if not delivery.done():
                    delivery.cancel()
            raise
        except Exception:
            pass
