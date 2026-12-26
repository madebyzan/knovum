from __future__ import annotations

import asyncio
import io
import json
import socket
import sys
from contextlib import AsyncExitStack
from pathlib import Path
from typing import Any

import pytest
from pydantic import BaseModel

from knovum_agent_runtime.contracts.generated.control import AgentInitialize
from knovum_agent_runtime.contracts.values import GRAPH_VERSION, PROTOCOL_VERSION
from knovum_agent_runtime.server import Server
from knovum_agent_runtime.transport import HostRejectedError, Peer, ProtocolClosedError


@pytest.mark.parametrize("obsolete", ["protocol", "previous_protocol", "graph", "previous_graph"])
def test_obsolete_runtime_is_rejected_before_opening_checkpoint(tmp_path: Path, obsolete: str) -> None:
    async def run() -> None:
        checkpoint = tmp_path / "checkpoint.sqlite"
        async with AsyncExitStack() as lifetime:
            server = Server(Peer(io.BytesIO(), io.BytesIO()), lifetime)
            request = AgentInitialize(
                protocol_version={"protocol": 0, "previous_protocol": 3}.get(obsolete, PROTOCOL_VERSION),
                graph_version={
                    "graph": "obsolete",
                    "previous_graph": GRAPH_VERSION.replace("knovum-agent-v2/", "knovum-agent-v1/"),
                }.get(obsolete, GRAPH_VERSION),
                checkpoint_path=str(checkpoint),
            )
            with pytest.raises(HostRejectedError, match="version-unsupported"):
                await server.initialize(request)
            assert not checkpoint.exists()

    asyncio.run(run())


class Parameters(BaseModel):
    number: int


def test_duplex_request_can_call_host_while_control_is_received() -> None:
    async def run() -> None:
        host_socket, worker_socket = socket.socketpair()
        with (
            host_socket,
            worker_socket,
            host_socket.makefile("rwb", buffering=0) as host_io,
            worker_socket.makefile("rwb", buffering=0) as worker_io,
        ):
            host, worker = Peer(host_io, host_io), Peer(worker_io, worker_io)
            control = asyncio.Event()

            async def host_handler(method: str, value: Any) -> Any:
                assert method == "admit"
                return value["number"] + 1

            async def worker_handler(method: str, value: Any) -> Any:
                if method == "control":
                    control.set()
                    return None
                admitted = await worker.request("admit", Parameters.model_validate(value))
                await control.wait()
                return admitted

            tasks = [asyncio.create_task(host.run(host_handler)), asyncio.create_task(worker.run(worker_handler))]
            try:
                execution = asyncio.create_task(host.request("execute", Parameters(number=4)))
                await host.notify("control", Parameters(number=0))
                assert await asyncio.wait_for(execution, 2) == 5
            finally:
                host.close()
                worker.close()
                host_socket.shutdown(socket.SHUT_RDWR)
                await asyncio.gather(*tasks)

    asyncio.run(run())


def test_unexpected_exception_does_not_disclose_credentials(capsys: pytest.CaptureFixture[str]) -> None:
    async def run() -> None:
        source = io.BytesIO(b'{"jsonrpc":"2.0","id":"request","method":"agentRuntime.execute","params":{}}\n')
        sink = io.BytesIO()
        peer = Peer(source, sink)

        async def dispatch(method: str, value: Any) -> Any:
            raise ValueError("api-key-secret")

        await peer.run(dispatch)
        response = sink.getvalue()
        assert b"api-key-secret" not in response
        assert json.loads(response)["error"]["message"] == "agent-runtime-request-failed"

    asyncio.run(run())
    diagnostic_text = capsys.readouterr().err
    assert "api-key-secret" not in diagnostic_text
    diagnostic = json.loads(diagnostic_text)
    assert diagnostic["event"] == "agent_runtime_request_failed"
    assert diagnostic["method"] == "agentRuntime.execute"
    assert diagnostic["exceptionType"] == "builtins.ValueError"
    frame_files = [frame["file"] for frame in diagnostic["frames"]]
    assert frame_files[-1] == "test_transport.py"
    assert set(frame_files) <= {"transport.py", "test_transport.py"}
    assert all(isinstance(frame["line"], int) for frame in diagnostic["frames"])


def test_notification_host_rejected_error_is_reported_to_stderr(capsys: pytest.CaptureFixture[str]) -> None:
    async def run() -> None:
        source = io.BytesIO(b'{"jsonrpc":"2.0","method":"agentRuntime.control","params":{}}\n')
        sink = io.BytesIO()
        peer = Peer(source, sink)

        async def dispatch(_method: str, _value: Any) -> Any:
            raise HostRejectedError(-32000, "agent-runtime-execution-identity-mismatch")

        await peer.run(dispatch)
        assert sink.getvalue() == b""

    asyncio.run(run())
    diagnostic = json.loads(capsys.readouterr().err)
    assert diagnostic["event"] == "agent_runtime_request_failed"
    assert diagnostic["method"] == "agentRuntime.control"
    assert diagnostic["exceptionType"] == "knovum_agent_runtime.transport.HostRejectedError"


def test_error_response_is_written_before_diagnostic_channel_failure(monkeypatch: pytest.MonkeyPatch) -> None:
    class FailedDiagnosticStream:
        def write(self, _value: str) -> int:
            raise OSError("diagnostic-channel-failed")

        def flush(self) -> None:
            pass

    async def run() -> None:
        sink = io.BytesIO()
        peer = Peer(io.BytesIO(), sink)

        async def dispatch(_method: str, _value: Any) -> Any:
            raise ValueError("api-key-secret")

        monkeypatch.setattr(sys, "stderr", FailedDiagnosticStream())
        with pytest.raises(OSError, match="diagnostic-channel-failed"):
            await peer._dispatch(
                {"jsonrpc": "2.0", "id": "request", "method": "agentRuntime.execute", "params": {}}, dispatch
            )
        response = json.loads(sink.getvalue())
        assert response["error"]["message"] == "agent-runtime-request-failed"
        assert b"api-key-secret" not in sink.getvalue()

    asyncio.run(run())


@pytest.mark.parametrize("frame", [b"[]\n", b'{"jsonrpc":"1.0"}\n', b'{"jsonrpc":"2.0","id":"unknown","result":NaN}\n'])
def test_invalid_external_frames_fail_visibly(frame: bytes) -> None:
    async def run() -> None:
        peer = Peer(io.BytesIO(frame), io.BytesIO())
        with pytest.raises(ValueError):
            await peer.run(lambda method, value: asyncio.sleep(0))

    asyncio.run(run())


def test_disconnected_peer_rejects_new_work() -> None:
    async def run() -> None:
        peer = Peer(io.BytesIO(), io.BytesIO())
        peer.close()
        with pytest.raises(ProtocolClosedError):
            await peer.request("execute", Parameters(number=1))

    asyncio.run(run())


def test_shutdown_writes_response_before_closing_peer() -> None:
    async def run() -> None:
        host_socket, worker_socket = socket.socketpair()
        with (
            host_socket,
            worker_socket,
            host_socket.makefile("rwb", buffering=0) as host_io,
            worker_socket.makefile("rwb", buffering=0) as worker_io,
        ):
            async with AsyncExitStack() as lifetime:
                peer = Peer(worker_io, worker_io)
                server = Server(peer, lifetime)
                run_task = asyncio.create_task(peer.run(server.dispatch))
                try:
                    host_io.write(
                        b'{"jsonrpc":"2.0","id":"shutdown-1","method":"agentRuntime.shutdown","params":null}\n'
                    )
                    host_io.flush()
                    # Peer must reply and exit even though the host keeps stdin open (no EOF).
                    line = await asyncio.wait_for(asyncio.to_thread(host_io.readline), 2)
                    await asyncio.wait_for(run_task, 2)
                    assert json.loads(line) == {"jsonrpc": "2.0", "id": "shutdown-1", "result": None}
                finally:
                    peer.close()
                    host_socket.shutdown(socket.SHUT_RDWR)
                    await asyncio.gather(run_task, return_exceptions=True)

    asyncio.run(run())


def test_shutdown_does_not_close_before_shutdown_handler_replies() -> None:
    async def run() -> None:
        host_socket, worker_socket = socket.socketpair()
        with (
            host_socket,
            worker_socket,
            host_socket.makefile("rwb", buffering=0) as host_io,
            worker_socket.makefile("rwb", buffering=0) as worker_io,
        ):
            peer = Peer(worker_io, worker_io)
            shutdown_started = asyncio.Event()
            release_shutdown = asyncio.Event()

            async def dispatch(method: str, _params: Any) -> Any:
                if method == "slow.shutdown":
                    peer.request_shutdown()
                    shutdown_started.set()
                    await release_shutdown.wait()
                    return "bye"
                await shutdown_started.wait()
                return "ping"

            run_task = asyncio.create_task(peer.run(dispatch))
            try:
                host_io.write(
                    b'{"jsonrpc":"2.0","id":"sd","method":"slow.shutdown","params":null}\n'
                    b'{"jsonrpc":"2.0","id":"fast","method":"fast.ping","params":null}\n'
                )
                host_io.flush()
                first = json.loads(await asyncio.wait_for(asyncio.to_thread(host_io.readline), 2))
                assert first == {"jsonrpc": "2.0", "id": "fast", "result": "ping"}
                assert not run_task.done()
                release_shutdown.set()
                second = json.loads(await asyncio.wait_for(asyncio.to_thread(host_io.readline), 2))
                await asyncio.wait_for(run_task, 2)
                assert second == {"jsonrpc": "2.0", "id": "sd", "result": "bye"}
            finally:
                peer.close()
                host_socket.shutdown(socket.SHUT_RDWR)
                await asyncio.gather(run_task, return_exceptions=True)

    asyncio.run(run())
