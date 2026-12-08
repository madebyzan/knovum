pub(crate) mod control;
pub(crate) mod messages;
pub(crate) mod models;
pub(crate) mod tools;

pub(crate) const PROTOCOL_VERSION: u16 = 1;
pub(crate) const GRAPH_VERSION: &str = "knovum-agent-v2/deepagents-0.7.46/langgraph-1.2.25";
#[cfg(any(test, feature = "contract-codegen"))]
pub(crate) const MAX_FRAME_BYTES: usize = 32 * 1024 * 1024;
#[cfg(any(test, feature = "contract-codegen"))]
pub(crate) const MAX_PENDING_REQUESTS: usize = 64;
#[cfg(any(test, feature = "contract-codegen"))]
pub(crate) const RPC_METHODS: &[&str] = &[
    "agentRuntime.control",
    "agentRuntime.execute",
    "agentRuntime.initialize",
    "agentRuntime.projection",
    "agentRuntime.pruneThreads",
    "agentRuntime.shutdown",
];
#[cfg(any(test, feature = "contract-codegen"))]
pub(crate) const RESEARCH_EXCLUDED_TOOLS: &[&str] = &[
    "write_file",
    "edit_file",
    "delete",
    "execute",
    "task",
    "write_todos",
];

// Collect the closed wire graph used by the Python contract generator.
#[allow(dead_code)]
#[derive(schemars::JsonSchema)]
pub(crate) struct AgentWireSchemas {
    initialize: control::AgentInitialize,
    ready: control::AgentReady,
    prune_threads: control::AgentPruneThreads,
    execute: control::AgentExecute,
    execution_observation: control::AgentExecutionObservation,
    control: control::AgentControl,
    projection_request: messages::AgentProjectionRequest,
    projection: messages::AgentProjection,
    delta: messages::AgentContentDelta,
    tool_invocation: tools::AgentToolInvocation,
    tool_outcome: tools::AgentToolOutcome,
    model_admission: models::AgentModelAdmission,
    model_completion: models::AgentModelCompletion,
    model_failure: models::AgentModelFailure,
    tool_admission: tools::AgentToolAdmission,
}
