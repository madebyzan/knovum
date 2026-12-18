#[cfg(not(target_os = "windows"))]
mod unsupported;
#[cfg(target_os = "windows")]
mod windows;

#[cfg(not(target_os = "windows"))]
use unsupported as os;
#[cfg(target_os = "windows")]
use windows as os;

use std::path::Path;

use serde::Deserialize;

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub(crate) enum ExternalLocation {
    Word {
        quote: Option<String>,
    },
    Slides {
        slide: usize,
    },
    Sheet {
        sheet: String,
        range: Option<String>,
    },
}

pub fn open_at_location(source: &Path, location: ExternalLocation) -> Result<(), String> {
    os::open_at_location(source, location)
}
