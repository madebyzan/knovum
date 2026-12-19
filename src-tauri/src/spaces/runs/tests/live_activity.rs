use super::*;

#[test]
fn tracks_updates_and_clears_run_activity_on_drop() {
    let run_id = format!("live-activity-test-{}", uuid::Uuid::new_v4());
    {
        let _guard = track(&run_id);
        set_stage(&run_id, "generatingImage", None);
        assert_eq!(
            get(&run_id),
            Some(RunActivity::Stage {
                stage: "generatingImage".into(),
                progress_pct: None,
            })
        );
        set_message(&run_id, "  Generating   image with skill  ");
        assert_eq!(
            get(&run_id),
            Some(RunActivity::Message {
                message: "Generating image with skill".into(),
            })
        );
        set_stage(&run_id, "renderingSubtitles", Some(120));
        assert_eq!(
            get(&run_id),
            Some(RunActivity::Stage {
                stage: "renderingSubtitles".into(),
                progress_pct: Some(100),
            })
        );
    }
    assert_eq!(get(&run_id), None);
}
