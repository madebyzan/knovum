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

#[cfg(target_os = "linux")]
#[test]
fn linux_renderer_rasterizes_a_pdf_cover_when_poppler_is_available() {
    if std::process::Command::new("pdfinfo")
        .arg("-v")
        .output()
        .is_err()
        || std::process::Command::new("pdftoppm")
            .arg("-v")
            .output()
            .is_err()
    {
        return;
    }
    let path = std::env::temp_dir().join(format!("knovum-pdf-test-{}.pdf", uuid::Uuid::new_v4()));
    std::fs::write(&path, minimal_pdf()).expect("write test PDF");
    let renderer = super::PdfRenderer::open(&path).expect("open test PDF");
    let raster = renderer.render_cover_page(1).expect("rasterize test PDF");
    assert!(raster.width > 0 && raster.height > 0 && !raster.bytes.is_empty());
    let _ = std::fs::remove_file(path);
}

#[cfg(target_os = "linux")]
fn minimal_pdf() -> Vec<u8> {
    let objects = [
        "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>\nendobj\n",
        "4 0 obj\n<< /Length 36 >>\nstream\nBT /F1 12 Tf 10 10 Td (Knovum) Tj ET\nendstream\nendobj\n",
        "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    ];
    let mut pdf = b"%PDF-1.4\n".to_vec();
    let object_count = objects.len();
    let mut offsets = Vec::with_capacity(objects.len());
    for object in objects {
        offsets.push(pdf.len());
        pdf.extend_from_slice(object.as_bytes());
    }
    let xref = pdf.len();
    pdf.extend_from_slice(
        format!("xref\n0 {}\n0000000000 65535 f \n", object_count + 1).as_bytes(),
    );
    for offset in offsets {
        pdf.extend_from_slice(format!("{offset:010} 00000 n \n").as_bytes());
    }
    pdf.extend_from_slice(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n",
            object_count + 1
        )
        .as_bytes(),
    );
    pdf
}
