use super::dimensions;

#[test]
fn dimensions_fill_2048_long_edge_for_standard_portrait_pages() {
    // US Letter (612 x 792 pt) and A4 (595 x 842 pt) reach full 2048 px HiDPI long edge.
    assert_eq!(dimensions(612.0, 792.0).unwrap(), (1583, 2048));
    assert_eq!(dimensions(595.0, 842.0).unwrap(), (1448, 2048));
}

#[test]
fn dimensions_cap_scale_on_small_regions_and_reject_invalid_sizes() {
    assert_eq!(dimensions(200.0, 100.0).unwrap(), (600, 300));
    assert!(dimensions(0.0, 100.0).is_err());
    assert!(dimensions(f64::NAN, 100.0).is_err());
}
