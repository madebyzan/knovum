use super::normalize_segment;

#[test]
fn clamps_pyannote_frame_overshoot_at_audio_tail() {
    let turn = normalize_segment(9.5, 10.12, 1, 160_000)
        .expect("frame-grid tail overshoot should clamp cleanly")
        .expect("turn should remain non-empty");
    assert_eq!(turn.speaker_id, "1");
    assert_eq!(turn.start_ms, 9_500);
    assert_eq!(turn.end_ms, 10_000);
}

#[test]
fn allows_auto_detected_clusters_above_32_and_rejects_corrupt_timelines() {
    let turn = normalize_segment(1.0, 2.0, 35, 160_000)
        .expect("auto clustering above 32 should be accepted")
        .expect("turn should remain non-empty");
    assert_eq!(turn.speaker_id, "35");
    assert!(normalize_segment(1.0, 12.0, 0, 160_000).is_err());
    assert!(normalize_segment(2.0, 1.0, 0, 160_000).is_err());
    assert!(normalize_segment(1.0, 2.0, -1, 160_000).is_err());
}
