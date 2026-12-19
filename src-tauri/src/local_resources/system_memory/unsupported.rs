use super::MemorySnapshot;

pub(crate) fn physical_memory() -> Result<u64, String> {
    Err("unsupported_device: Local inference is not qualified for this platform".into())
}

pub(crate) fn snapshot() -> Result<MemorySnapshot, String> {
    Err("unsupported_device: Local inference is not qualified for this platform".into())
}
