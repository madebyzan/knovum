use std::path::{Component, Path};

/// Which rule rejects an untrusted archive member path. The callers own their message text; this
/// owner only decides whether the path may be materialised inside an archive root.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum PathRejection {
    /// The path cannot name a file below the archive root.
    Structure,
    /// The path stays inside the root but cannot be created on a Windows filesystem.
    Portability,
}

/// The single rule set for a relative path that came out of an untrusted archive. The extension
/// package reader and the backup restore reader each validated this by hand and had drifted, so
/// the strictest union of the two is the owner: separators and drive prefixes, control
/// characters, the characters Windows rejects, absolute or traversing components, empty parts,
/// names ending in a dot or space, and Windows reserved device names.
pub(crate) fn rejection(path: &str) -> Option<PathRejection> {
    if path.is_empty()
        || path.contains(['\\', ':', '<', '>', '"', '|', '?', '*'])
        || path.chars().any(char::is_control)
        || Path::new(path).is_absolute()
        || Path::new(path)
            .components()
            .any(|part| !matches!(part, Component::Normal(_)))
        || path.split('/').any(|part| part.is_empty())
    {
        return Some(PathRejection::Structure);
    }
    if path
        .split('/')
        .any(|part| part.ends_with(['.', ' ']) || windows_reserved(part))
    {
        return Some(PathRejection::Portability);
    }
    None
}

/// `CON`, `PRN`, `AUX`, `NUL` and `COM1`-`COM9`/`LPT1`-`LPT9` are device names on Windows even
/// with an extension, and a file by that name cannot be removed normally. Higher-numbered
/// variants (`COM10`) are ordinary names.
fn windows_reserved(part: &str) -> bool {
    let stem = part
        .split('.')
        .next()
        .unwrap_or_default()
        .to_ascii_uppercase();
    matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (stem.len() == 4
            && (stem.starts_with("COM") || stem.starts_with("LPT"))
            && matches!(stem.as_bytes()[3], b'1'..=b'9'))
}

#[cfg(test)]
#[path = "tests/archive_path.rs"]
mod tests;
