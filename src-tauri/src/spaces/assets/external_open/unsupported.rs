use std::path::Path;

use super::ExternalLocation;

pub(super) fn open_at_location(_source: &Path, _location: ExternalLocation) -> Result<(), String> {
    Err("Precise Microsoft Office navigation is currently available on Windows only".into())
}
