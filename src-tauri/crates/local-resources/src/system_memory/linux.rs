use std::fs;

use super::MemorySnapshot;

fn memory_info() -> Result<(u64, u64), String> {
    let contents = fs::read_to_string("/proc/meminfo").map_err(|error| {
        format!("resource_exhausted: Linux memory information is unavailable: {error}")
    })?;
    let mut total_kib = None;
    let mut available_kib = None;
    for line in contents.lines() {
        let Some((name, value)) = line.split_once(':') else {
            continue;
        };
        let Some(kib) = value
            .split_whitespace()
            .next()
            .and_then(|value| value.parse::<u64>().ok())
        else {
            continue;
        };
        match name {
            "MemTotal" => total_kib = Some(kib),
            "MemAvailable" => available_kib = Some(kib),
            _ => {}
        }
    }
    let total_bytes = total_kib
        .and_then(|value| value.checked_mul(1024))
        .filter(|value| *value > 0)
        .ok_or("resource_exhausted: Linux physical memory is unavailable")?;
    let available_bytes = available_kib
        .and_then(|value| value.checked_mul(1024))
        .filter(|value| *value > 0)
        .ok_or("resource_exhausted: Linux available memory is unavailable")?;
    Ok((total_bytes, available_bytes))
}

pub(crate) fn physical_memory() -> Result<u64, String> {
    memory_info().map(|(total_bytes, _)| total_bytes)
}

pub(crate) fn snapshot() -> Result<MemorySnapshot, String> {
    let (total_bytes, available_bytes) = memory_info()?;
    Ok(MemorySnapshot {
        total_bytes,
        available_bytes,
    })
}
