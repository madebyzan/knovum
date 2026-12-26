from __future__ import annotations

import asyncio
import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from agent_runtime.production_fixtures import LedgerHost, bind_script
from agent_runtime.sdk_fixtures import answer
from agent_runtime.test_execution import request_value
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from knovum_agent_runtime.contracts.generated.control import AgentExecute, AgentExecutionIdentity
from knovum_agent_runtime.contracts.generated.tools import AgentToolDefinition
from knovum_agent_runtime.control import ControlMiddleware, ExecutionContext, find_tool_call_message
from knovum_agent_runtime.execution import Execution
from knovum_agent_runtime.host_tools import create_tool


def test_business_child_interrupt_replays_one_durable_intent_after_reopening(tmp_path: Path, monkeypatch) -> None:
    class ChildHost(LedgerHost):
        ready = False
        intents: set[tuple[str, str, str]] = set()

        async def request(self, method, params):
            response = await super().request(method, params)
            if method == "agentRuntime.invokeTool":
                value = self.calls[-1][1]
                self.intents.add((value["graphNamespace"], value["messageId"], value["toolCallId"]))
                if not self.ready:
                    return {"type": "await_child", "runId": "existing-child"}
                return {"type": "completed", "value": {"runId": "existing-child", "state": "succeeded"}, "media": []}
            return response

    async def run() -> None:
        scripts = {
            "main": [
                AIMessage(
                    id="business-intent",
                    content="",
                    tool_calls=[{"name": "knovum_generate_image_v1", "args": {}, "id": "business-call"}],
                    usage_metadata={"input_tokens": 10, "output_tokens": 5, "total_tokens": 15},
                ),
                answer("published", message_id="final-answer"),
            ],
            "context_summary": [answer("unused", message_id="unused")],
            "research": [],
        }
        bind_script(monkeypatch, scripts)
        value = request_value(tmp_path)
        value["tools"] = [
            {
                "name": "knovum_generate_image_v1",
                "description": "Generate an authorized image.",
                "parameters": {"type": "object", "properties": {}},
                "readOnly": False,
            }
        ]
        host = ChildHost()
        path = str(tmp_path / "checkpoint.sqlite")
        async with AsyncSqliteSaver.from_conn_string(path) as saver:
            observation = await Execution(AgentExecute.model_validate_json(json.dumps(value)), saver, host).run()
            assert observation.state.value == "interrupted"
            assert [item.model_dump(mode="json", by_alias=True) for item in observation.interrupts] == [
                {"type": "child_run", "runId": "existing-child"}
            ]
            assert len(host.intents) == 1
        host.ready = True
        scripts["main"] = [answer("published", message_id="final-answer")]
        bind_script(monkeypatch, scripts)
        value["messages"] = []
        value["resume"] = True
        value["afterCheckpointId"] = observation.checkpoint_id
        value["identity"]["controlEpoch"] = 1
        async with AsyncSqliteSaver.from_conn_string(path) as saver:
            observation = await Execution(AgentExecute.model_validate_json(json.dumps(value)), saver, host).run()
            assert observation.state.value == "completed"
            assert len(host.intents) == 1
            invocations = [params for method, params in host.calls if method == "agentRuntime.invokeTool"]
            assert len(invocations) == 2
            assert invocations[0]["identity"]["controlEpoch"] == 0
            assert invocations[1]["identity"]["controlEpoch"] == 1
            assert set(host.states.values()) == {"committed"}

    asyncio.run(run())


def test_find_tool_call_message_matches_exact_tool_call_id_across_interleaved_messages() -> None:
    first = AIMessage(
        id="ai-1",
        content="",
        tool_calls=[
            {"id": "call-1", "name": "lookup", "args": {}},
            {"id": "call-sibling", "name": "other", "args": {}},
        ],
    )
    second = AIMessage(
        id="ai-2",
        content="interleaved assistant turn",
        tool_calls=[{"id": "call-2", "name": "unrelated", "args": {}}],
    )
    messages = [HumanMessage(id="input:1", content="hi"), first, second]

    assert find_tool_call_message(messages, "call-1") is first
    assert find_tool_call_message(messages, "call-2") is second
    with pytest.raises(RuntimeError, match="agent-runtime-tool-intent-not-durable"):
        find_tool_call_message(messages, "missing-call")
    with pytest.raises(RuntimeError, match="agent-runtime-tool-intent-not-durable"):
        find_tool_call_message([], "call-1")
    with pytest.raises(RuntimeError, match="agent-runtime-tool-intent-not-durable"):
        find_tool_call_message(messages, None)


def test_control_middleware_and_host_tool_use_matching_ai_message_when_interleaved() -> None:
    async def run() -> None:
        host = LedgerHost()

        async def invoke_request(method: str, params: Any) -> Any:
            response = await LedgerHost.request(host, method, params)
            if method == "agentRuntime.invokeTool":
                return {"type": "completed", "value": {"ok": True}, "media": []}
            return response

        host.request = invoke_request  # type: ignore[method-assign]
        identity = AgentExecutionIdentity(
            run_id="run-1", thread_id="thread-1", execution_revision="rev-1", control_epoch=0
        )

        class StubProjection:
            async def latest_checkpoint_id(self) -> str:
                return "cp-1"

        context = ExecutionContext(
            identity=identity,
            peer=host,  # type: ignore[arg-type]
            graph=None,  # type: ignore[arg-type]
            projection=StubProjection(),  # type: ignore[arg-type]
        )
        first = AIMessage(
            id="ai-first",
            content="",
            tool_calls=[
                {"id": "call-first", "name": "lookup", "args": {}},
                {"id": "call-sibling", "name": "sibling", "args": {}},
            ],
        )
        later = AIMessage(
            id="ai-later",
            content="",
            tool_calls=[{"id": "call-later", "name": "different", "args": {}}],
        )
        state = {"messages": [first, later]}
        runtime = SimpleNamespace(
            context=context,
            state=state,
            config={"configurable": {"checkpoint_ns": "root"}},
            tool_call_id="call-first",
        )
        middleware = ControlMiddleware()
        request = SimpleNamespace(
            runtime=runtime,
            state=state,
            tool_call={"id": "call-first", "name": "lookup", "args": {}},
        )

        async def handler(_req: Any) -> ToolMessage:
            return ToolMessage(content="ok", tool_call_id="call-first")

        await middleware.awrap_tool_call(request, handler)  # type: ignore[arg-type]
        definition = AgentToolDefinition.model_validate_json(
            json.dumps(
                {
                    "name": "lookup",
                    "description": "Lookup",
                    "parameters": {"type": "object", "properties": {}},
                    "readOnly": True,
                }
            )
        )
        built_tool = create_tool(definition)
        assert built_tool.coroutine is not None
        await built_tool.coroutine(runtime=runtime)

        admitted = [params for method, params in host.calls if method == "agentRuntime.admitTool"]
        invoked = [params for method, params in host.calls if method == "agentRuntime.invokeTool"]
        assert admitted[0]["messageId"] == "ai-first"
        assert admitted[0]["siblingTools"] == ["lookup", "sibling"]
        assert invoked[0]["messageId"] == "ai-first"
        assert invoked[0]["toolCallId"] == "call-first"

    asyncio.run(run())
