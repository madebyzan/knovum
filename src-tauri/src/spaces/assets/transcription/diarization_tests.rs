use super::clamp_turns_to_duration;
use knovum_inference_contracts::speech_wire::SpeakerTurn;

#[test]
fn clamps_minor_container_duration_drift_and_rejects_large_overshoot() {
    let turns = vec![
        SpeakerTurn {
            speaker_id: "0".into(),
            start_ms: 9_000,
            end_ms: 10_080,
        },
        SpeakerTurn {
            speaker_id: "1".into(),
            start_ms: 10_020,
            end_ms: 10_090,
        },
    ];
    let clamped = clamp_turns_to_duration(turns, 10_000).expect("minor drift should clamp");
    assert_eq!(clamped.len(), 1);
    assert_eq!(clamped[0].end_ms, 10_000);

    let corrupt = vec![SpeakerTurn {
        speaker_id: "0".into(),
        start_ms: 9_000,
        end_ms: 12_000,
    }];
    assert!(clamp_turns_to_duration(corrupt, 10_000).is_err());
}
