use std::path::Path;

use knovum_media::file_inspection::{classify_file, is_sensitive_file, ResourceClassification};

/// Quick Look and Windows Shell choose a renderer from the real file name and extension.
pub(crate) fn supports(source: &Path) -> bool {
    source.is_file() && renderable(source)
}

/// Source code owns a text preview. Native media, images and documents use the operating system's
/// registered thumbnail provider.
pub(super) fn renderable(source: &Path) -> bool {
    if is_sensitive_file(source) {
        return false;
    }
    #[cfg(target_os = "linux")]
    {
        return is_pdf(source)
            || matches!(
                classify_file(source),
                ResourceClassification::Image
                    | ResourceClassification::Video
                    | ResourceClassification::Audio
            );
    }
    #[cfg(not(target_os = "linux"))]
    matches!(
        classify_file(source),
        ResourceClassification::File
            | ResourceClassification::TextDocument
            | ResourceClassification::Image
            | ResourceClassification::Video
            | ResourceClassification::Audio
    )
}

#[cfg(target_os = "linux")]
fn is_pdf(source: &Path) -> bool {
    source
        .extension()
        .and_then(|value| value.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("pdf"))
}
