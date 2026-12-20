use super::{dimensions, PdfRenderLimits};

#[test]
fn cover_dimensions_fill_3072_long_edge_for_standard_portrait_pages() {
    // US Letter (612 x 792 pt) and A4 (595 x 842 pt) reach full 3072 px HiDPI cover long edge.
    assert_eq!(
        dimensions(612.0, 792.0, PdfRenderLimits::COVER).unwrap(),
        (2374, 3072)
    );
    assert_eq!(
        dimensions(595.0, 842.0, PdfRenderLimits::COVER).unwrap(),
        (2171, 3072)
    );
}

#[test]
fn extraction_dimensions_keep_lean_budget_and_reject_invalid_sizes() {
    assert_eq!(
        dimensions(612.0, 792.0, PdfRenderLimits::EXTRACTION).unwrap(),
        (1224, 1584)
    );
    assert_eq!(
        dimensions(200.0, 100.0, PdfRenderLimits::COVER).unwrap(),
        (800, 400)
    );
    assert!(dimensions(0.0, 100.0, PdfRenderLimits::COVER).is_err());
    assert!(dimensions(f64::NAN, 100.0, PdfRenderLimits::EXTRACTION).is_err());
}
