//! Build-time ownership of Knovum's dynamically loaded compiled inference suppliers.
//! Cargo metadata exposes the sealed install tree to the immediate desktop consumer.

pub const RUNTIME_DIRECTORY: &str = env!("KNOVUM_INFERENCE_LIBRARIES_DIRECTORY");
