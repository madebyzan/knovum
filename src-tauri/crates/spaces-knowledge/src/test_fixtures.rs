use knovum_inference_contracts::speech_wire::{SpeechTranscriptArtifact, SpeechTranscriptSegment};
use knovum_media::media::transcript::{self, TranscriptProvenance, TranscriptSegment};
use serde_json::{json, Value};

/// A valid edit that changes the picture: a quarter turn, everything else left alone.
pub(crate) fn quarter_turn_image_edit() -> Value {
    json!({
        "version": 1,
        "crop": {"x": 0.0, "y": 0.0, "width": 1.0, "height": 1.0},
        "rotation": 90.0,
        "flipHorizontal": false,
        "flipVertical": false,
        "adjustments": {
            "exposure": 0.0, "contrast": 0.0, "highlights": 0.0,
            "shadows": 0.0, "whites": 0.0, "blacks": 0.0,
            "saturation": 0.0, "warmth": 0.0, "sharpness": 0.0,
            "vignette": 0.0, "vibrance": 0.0, "tint": 0.0,
            "clarity": 0.0, "grain": 0.0, "softLight": 0.0, "glow": 0.0
        },
    })
}

pub(crate) fn media_knowledge_fixture(
    source_revision: &str,
    segments: Vec<TranscriptSegment>,
) -> Value {
    let duration_ms = segments.last().map_or(0, |segment| segment.end_ms);
    let artifact = SpeechTranscriptArtifact {
        language: "en".into(),
        duration_ms,
        speech_duration_ms: duration_ms,
        segments: segments
            .into_iter()
            .map(|segment| SpeechTranscriptSegment {
                start_ms: segment.start_ms,
                end_ms: segment.end_ms,
                text: segment.text,
                words: Vec::new(),
            })
            .collect(),
    };
    let transcript = transcript::from_speech(
        artifact,
        duration_ms,
        source_revision,
        TranscriptProvenance {
            engine_id: "whisper-cpp".into(),
            model_spec_id: "whisper-small-v1".into(),
            model_revision: "test-model-revision".into(),
            timing: "segment_only".into(),
        },
    )
    .unwrap();
    json!({"schemaVersion":1,"sourceRevision":source_revision,"transcript":transcript})
}
