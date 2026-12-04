# Generated from Rust contracts. Do not edit.
PROTOCOL_VERSION = 1
GRAPH_VERSION = "knovum-agent-v2/deepagents-0.7.22/langgraph-1.2.14"
MAX_FRAME_BYTES = 33554432
MAX_PENDING_REQUESTS = 64
RPC_METHODS: frozenset[str] = frozenset(
    [
        "agentRuntime.control",
        "agentRuntime.execute",
        "agentRuntime.initialize",
        "agentRuntime.projection",
        "agentRuntime.pruneThreads",
        "agentRuntime.shutdown",
    ]
)
RESEARCH_EXCLUDED_TOOLS: frozenset[str] = frozenset(
    [
        "write_file",
        "edit_file",
        "delete",
        "execute",
        "task",
        "write_todos",
    ]
)
