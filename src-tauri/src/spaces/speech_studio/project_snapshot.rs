use serde::Serialize;

use super::contracts::{SpeechProjectOverview, SpeechSegment};
use super::project_config::ProjectOutputConfig;

#[derive(Debug, Serialize, sqlx::FromRow, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpeechProjectRevision {
    pub id: String,
    pub project_id: String,
    pub revision: i64,
    pub source_revision: String,
    #[sqlx(json)]
    pub pronunciation_lexicon: std::collections::BTreeMap<String, String>,
    #[sqlx(json)]
    pub output_config: ProjectOutputConfig,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub output_asset_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub output_sha256: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub output_sample_rate: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub output_sample_count: Option<i64>,
    pub created_at: i64,
}

#[derive(Debug, Serialize, sqlx::FromRow, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpeechProjectSnapshot {
    pub project: SpeechProjectOverview,
    pub revision: SpeechProjectRevision,
    pub segments: Vec<SpeechSegment>,
}
