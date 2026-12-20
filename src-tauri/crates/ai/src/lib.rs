pub mod capabilities;
pub mod channel;
pub mod commands;
pub mod contracts;
pub mod executions;
pub mod host;
pub mod local_runtime;
pub mod model_turn;
pub mod models;
pub mod providers;
pub mod queries;
pub mod settings;
pub mod tasks;
pub mod transport;
pub mod usage;

pub use channel::EventSink;
pub use host::{configure_host, AiHostHooks, AiRuntime, BoundedImageFetcher, PublicMediaHost};

pub fn usage_migrator() -> &'static sqlx::migrate::Migrator {
    usage::migrator()
}
