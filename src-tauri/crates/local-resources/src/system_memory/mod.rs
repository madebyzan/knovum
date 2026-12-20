#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
mod unsupported;
#[cfg(target_os = "windows")]
mod windows;

#[cfg(target_os = "linux")]
pub(crate) use linux::{physical_memory, snapshot};
#[cfg(target_os = "macos")]
pub use macos::{physical_memory, snapshot};
#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
pub use unsupported::{physical_memory, snapshot};
#[cfg(target_os = "windows")]
pub use windows::{physical_memory, snapshot};

#[derive(Clone, Copy)]
pub struct MemorySnapshot {
    pub total_bytes: u64,
    pub available_bytes: u64,
}

#[cfg(test)]
#[path = "../tests/system_memory.rs"]
mod tests;
