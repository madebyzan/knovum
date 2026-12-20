pub use super::super::document::read_snapshot;
use super::{DocumentFileSource, DocumentFormat};

pub(super) fn read(source: &DocumentFileSource) -> Result<Vec<u8>, String> {
    read_snapshot(source, 128 * 1024 * 1024)
}

pub(super) fn render(
    source: &DocumentFileSource,
    format: DocumentFormat,
) -> Result<Vec<u8>, String> {
    let bytes = read(source)?;
    source.validate()?;
    if source
        .path
        .extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("pdf"))
    {
        return Err("PDF conversion requires a page-qualified PDF input".into());
    }
    super::office::render(source, bytes, format)
}
