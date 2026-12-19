use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};

use super::MemorySnapshot;

pub(crate) fn physical_memory() -> Result<u64, String> {
    // Deliberately not GetPhysicallyInstalledSystemMemory: that reports the SMBIOS installed size,
    // which counts memory the firmware reserved and no process can ever be given. Admission asks
    // what this machine can actually allocate, so usable physical memory is the only source.
    let total_bytes = snapshot()?.total_bytes;
    if total_bytes == 0 {
        return Err("resource_exhausted: Physical memory is unavailable".into());
    }
    Ok(total_bytes)
}

pub(crate) fn snapshot() -> Result<MemorySnapshot, String> {
    let mut status = MEMORYSTATUSEX {
        dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
        ..Default::default()
    };
    unsafe { GlobalMemoryStatusEx(&mut status) }.map_err(|error| {
        format!("resource_exhausted: Available memory could not be determined: {error}")
    })?;
    Ok(MemorySnapshot {
        total_bytes: status.ullTotalPhys,
        available_bytes: status.ullAvailPhys,
    })
}
