pub mod artifacts;
mod catalog;
mod connection;
pub mod contracts;
pub mod conversation;
mod direct_endpoints;
pub mod discovery;
mod error;
mod installed_clients;
pub mod policy;
pub mod prompt;
mod protocol;
pub mod registry;
mod resource_links;
pub mod sandbox;
pub mod session;
pub mod task;
mod updates;

pub use catalog::apply_snapshot_agents;
pub use contracts::{
    is_valid_agent_id, AgentApprovalDecision, AgentApprovalMode, AgentApprovalRequest,
    ArtifactDeliverable, ExternalAgentConnectionKind, ExternalAgentDescriptor, ExternalAgentHelp,
    ExternalAgentInstallation, ExternalAgentKind, RemoteAgentSpec, SandboxStatus,
};
pub use discovery::detect_external_agent_installations;
pub use policy::{ApprovalHandler, ApprovalPolicy};
