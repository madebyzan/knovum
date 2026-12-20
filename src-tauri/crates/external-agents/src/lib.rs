pub mod artifacts;
mod catalog;
mod connection;
pub mod contracts;
pub mod conversation;
mod direct_endpoints;
pub mod discovery;
mod error;
mod help;
mod installed_clients;
pub mod permissions;
pub mod prompt;
mod protocol;
pub mod registry;
mod resource_links;
pub mod session;
pub mod task;
mod updates;

pub use contracts::{
    ExternalAgentConnectionKind, ExternalAgentDescriptor, ExternalAgentHelp,
    ExternalAgentInstallation, ExternalAgentKind,
};
pub use discovery::detect_external_agent_installations;
