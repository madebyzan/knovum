#[cfg(target_os = "macos")]
mod macos;
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
mod unsupported;
#[cfg(target_os = "windows")]
mod windows;

#[cfg(target_os = "macos")]
pub(crate) use macos::{physical_memory, snapshot};
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub(crate) use unsupported::{physical_memory, snapshot};
#[cfg(target_os = "windows")]
pub(crate) use windows::{physical_memory, snapshot};

#[derive(Clone, Copy)]
pub(crate) struct MemorySnapshot {
    pub(crate) total_bytes: u64,
    pub(crate) available_bytes: u64,
}

#[cfg(all(test, any(target_os = "macos", target_os = "windows")))]
#[path = "../tests/system_memory.rs"]
mod tests;
