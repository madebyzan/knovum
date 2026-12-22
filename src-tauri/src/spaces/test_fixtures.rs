use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Mutex,
};

use knovum_ai::{
    contracts::{
        ExecutionCapability, ExecutionSource, ModelExecutionTarget, TaskExecutionTarget,
        TaskTargetSelection,
    },
    settings,
    tasks::completion::{TaskCompletionOutput, TaskExecutor, TaskInput},
};
use knovum_external_agents::ExternalAgentKind;
use knovum_foundation::app_error::{AppError, AppResult};
use knovum_inference_contracts::speech_wire::{SpeechTranscriptArtifact, SpeechTranscriptSegment};
use knovum_media::transcript::{self, TranscriptProvenance, TranscriptSegment};
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

pub(crate) struct ExecutorSpy {
    pub(crate) agent_calls: AtomicUsize,
    pub(crate) model_calls: AtomicUsize,
    pub(crate) inputs: Mutex<Vec<TaskInput>>,
    response: AppResult<String>,
}

impl ExecutorSpy {
    pub(crate) fn returns(text: impl Into<String>) -> Self {
        Self {
            agent_calls: AtomicUsize::new(0),
            model_calls: AtomicUsize::new(0),
            inputs: Mutex::new(Vec::new()),
            response: Ok(text.into()),
        }
    }

    pub(crate) fn fails(error: AppError) -> Self {
        Self {
            agent_calls: AtomicUsize::new(0),
            model_calls: AtomicUsize::new(0),
            inputs: Mutex::new(Vec::new()),
            response: Err(error),
        }
    }

    pub(crate) fn assert_agent_only(&self) {
        assert!(self.agent_calls.load(Ordering::SeqCst) > 0);
        assert_eq!(self.model_calls.load(Ordering::SeqCst), 0);
    }
}

impl TaskExecutor for ExecutorSpy {
    async fn model(
        &self,
        target: ModelExecutionTarget,
        _: TaskInput,
        _: CancellationToken,
    ) -> AppResult<TaskCompletionOutput> {
        self.model_calls.fetch_add(1, Ordering::SeqCst);
        Ok(TaskCompletionOutput {
            text: self.response.clone()?,
            execution_source: ExecutionSource::Model {
                provider: target.provider,
                model: target.model,
            },
            usage: None,
        })
    }

    async fn agent(
        &self,
        kind: ExternalAgentKind,
        input: TaskInput,
        _: CancellationToken,
    ) -> AppResult<TaskCompletionOutput> {
        self.agent_calls.fetch_add(1, Ordering::SeqCst);
        self.inputs.lock().unwrap().push(input);
        Ok(TaskCompletionOutput {
            text: self.response.clone()?,
            execution_source: ExecutionSource::Agent { runtime_kind: kind },
            usage: None,
        })
    }
}

pub(crate) fn agent_target(capability: ExecutionCapability) -> TaskExecutionTarget {
    let settings = serde_json::from_value(json!({
        "connections": [],
        "desktopAgents": [{ "kind": "codex", "enabled": true }],
        "defaults": {
            "defaultTarget": { "type": "agent", "runtimeKind": "codex" },
            "writing": null,
            "agent": null,
            "visualUnderstanding": null,
            "translation": null,
            "imageGeneration": null,
            "videoGeneration": null
        }
    }))
    .unwrap();
    settings::resolve_task_settings(
        settings,
        TaskTargetSelection::Agent {
            runtime_kind: ExternalAgentKind::from_static("codex"),
        },
        capability,
    )
    .unwrap()
}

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
