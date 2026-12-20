#[cfg(target_os = "macos")]
mod macos;
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
mod unsupported;
#[cfg(target_os = "windows")]
mod windows;

#[cfg(target_os = "macos")]
pub use macos::{physical_memory, snapshot};
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub use unsupported::{physical_memory, snapshot};
#[cfg(target_os = "windows")]
pub use windows::{physical_memory, snapshot};

#[derive(Clone, Copy)]
pub struct MemorySnapshot {
    pub total_bytes: u64,
    pub available_bytes: u64,
}

#[cfg(all(test, any(target_os = "macos", target_os = "windows")))]
#[path = "../tests/system_memory.rs"]
mod tests;
