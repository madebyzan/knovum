mod plan;

use sqlx::{sqlite::SqliteRow, Row, Sqlite, SqlitePool, Transaction};

use super::contracts::GenerateSpeechProjectRequest;
use crate::spaces::{authorization::RunScope, db, runs::RunObservation};

pub(super) const WORKFLOW: &str = "speech_project_generation_v1";

pub(super) async fn start(
    pool: &SqlitePool,
    request: GenerateSpeechProjectRequest,
    runtime_digests: &super::runtime_identity::RuntimeDigests,
    output: &super::output_reservation::OutputContext,
) -> Result<RunObservation, String> {
    uuid::Uuid::parse_str(&request.request_id)
        .map_err(|_| "Speech generation request identity must be a UUID")?;
    uuid::Uuid::parse_str(&request.project_id)
        .map_err(|_| "Speech project identity must be a UUID")?;
    super::runtime_identity::validate(runtime_digests)?;
    let mut tx = db::begin_write(pool).await?;
    if let Some(row) =
        sqlx::query("SELECT scope_kind,home_space_id,input_snapshot FROM spaces_runs WHERE id=?")
            .bind(&request.request_id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(db::sql_error)?
    {
        let scope_kind: String = row.try_get("scope_kind").map_err(db::sql_error)?;
        let scope = RunScope::from_db(
            &scope_kind,
            row.try_get("home_space_id").map_err(db::sql_error)?,
        )?;
        let project_space_id: Option<String> =
            sqlx::query_scalar("SELECT space_id FROM spaces_speech_projects WHERE id=?")
                .bind(&request.project_id)
                .fetch_optional(&mut *tx)
                .await
                .map_err(db::sql_error)?;
        let expected_scope = RunScope::Space {
            space_id: project_space_id.ok_or("Speech project no longer exists")?,
        };
        let input: String = row.try_get("input_snapshot").map_err(db::sql_error)?;
        let input: serde_json::Value = serde_json::from_str(&input).map_err(db::json_error)?;
        if scope != expected_scope
            || input.get("workflow").and_then(serde_json::Value::as_str) != Some(WORKFLOW)
            || input.get("projectId").and_then(serde_json::Value::as_str)
                != Some(request.project_id.as_str())
            || input
                .get("expectedRevision")
                .and_then(serde_json::Value::as_i64)
                != Some(request.expected_revision)
        {
            return Err("speech-run-conflict: request identity belongs to another Run".into());
        }
        let frozen_runtime = super::runtime_identity::read_snapshot(&input)?;
        if &frozen_runtime != runtime_digests {
            return Err("runtime_mismatch: Speech Run Python runtime changed".into());
        }
        tx.commit().await.map_err(db::sql_error)?;
        return crate::spaces::runs::load_run(pool, &request.request_id).await;
    }
    let active: Option<(String, String, String, i64, String, String, String)> = sqlx::query_as(
        "SELECT p.space_id,p.project_type,p.active_revision_id,r.revision,r.output_config,p.source_node_id,p.title \
         FROM spaces_speech_projects p JOIN spaces_speech_project_revisions r \
         ON r.id=p.active_revision_id JOIN spaces_nodes n ON n.id=p.source_node_id AND n.space_id=p.space_id \
         WHERE p.id=? AND n.deleted_at IS NULL",
    )
    .bind(&request.project_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    let Some((space_id, project_type, revision_id, revision, output_config, source_node_id, title)) =
        active
    else {
        return Err("Speech project no longer exists".into());
    };
    if revision != request.expected_revision {
        return Err("stale_revision: speech project changed before generation".into());
    }
    let active_run: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM spaces_runs WHERE scope_kind='space' \
         AND home_space_id=? AND completed_at IS NULL \
         AND json_extract(input_snapshot,'$.workflow')=? \
         AND json_extract(input_snapshot,'$.projectId')=?)",
    )
    .bind(&space_id)
    .bind(WORKFLOW)
    .bind(&request.project_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    if active_run {
        return Err("Speech project already has an active Run".into());
    }
    let output_config: serde_json::Value =
        serde_json::from_str(&output_config).map_err(db::json_error)?;
    let config = super::project_config::parse(&project_type, &output_config)?;
    super::project_source::require(&mut tx, &space_id, &source_node_id, &config).await?;
    let segments = sqlx::query(
        "SELECT s.id,s.ordinal,s.chapter_key,s.speaker_key,s.voice_revision_id,v.engine_id \
         FROM spaces_speech_segments s JOIN spaces_voice_revisions v ON v.id=s.voice_revision_id \
         WHERE s.project_revision_id=? ORDER BY s.ordinal",
    )
    .bind(&revision_id)
    .fetch_all(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    if segments.is_empty() {
        return Err("Speech project has no segments to generate".into());
    }
    let profiles = segments
        .iter()
        .map(|row| {
            let engine: String = row.try_get("engine_id").map_err(db::sql_error)?;
            super::runtime_identity::profile_for_engine(&engine)
        })
        .collect::<Result<std::collections::BTreeSet<_>, String>>()?;
    if profiles != runtime_digests.keys().cloned().collect() {
        return Err("runtime_mismatch: speech project runtime packages changed".into());
    }
    if let super::project_config::ProjectOutputConfig::Audiobook(config) = &config {
        validate_audiobook_segments(config, &segments)?;
    }
    plan::create(
        &mut tx,
        &request,
        &space_id,
        &project_type,
        &revision_id,
        &segments,
        runtime_digests,
    )
    .await?;
    reserve_output(
        output,
        &mut tx,
        &request.request_id,
        &space_id,
        &source_node_id,
        &title,
        &config,
    )
    .await?;
    tx.commit().await.map_err(db::sql_error)?;
    crate::spaces::runs::announce_change();
    crate::spaces::runs::load_run(pool, &request.request_id).await
}

/// Reserves the node this Run will publish into, so the canvas shows the work and what it comes
/// from for as long as it runs.
async fn reserve_output(
    context: &super::output_reservation::OutputContext,
    tx: &mut Transaction<'_, Sqlite>,
    run_id: &str,
    space_id: &str,
    source_node_id: &str,
    title: &str,
    config: &super::project_config::ProjectOutputConfig,
) -> Result<(), String> {
    use super::project_config::ProjectOutputConfig;
    let (kind, extension, lineage) = match config {
        ProjectOutputConfig::VideoDubbing(_) => ("video", "mp4", "Video dubbed from its source"),
        ProjectOutputConfig::Audiobook(config) => (
            "audio",
            config.format.as_str(),
            "Audiobook narrated from source text",
        ),
        ProjectOutputConfig::ShortDubbing(config) => (
            "audio",
            config.format.as_str(),
            "Speech narrated from source text",
        ),
    };
    super::output_reservation::reserve(
        context,
        tx,
        space_id,
        run_id,
        source_node_id,
        vec![super::output_reservation::ReservedOutput {
            node_id: super::project_publication::output_node_id(run_id),
            kind,
            title: title.to_owned(),
            extension: extension.to_owned(),
        }],
        lineage,
    )
    .await
}

fn validate_audiobook_segments(
    config: &super::project_config::AudiobookOutputConfig,
    segments: &[SqliteRow],
) -> Result<(), String> {
    let keys = segments
        .iter()
        .map(|row| row.try_get::<Option<String>, _>("chapter_key"))
        .collect::<Result<Vec<_>, _>>()
        .map_err(db::sql_error)?;
    super::project_config::validate_chapter_order(config, keys.iter().map(Option::as_deref))?;
    for row in segments {
        let speaker_key = row
            .try_get::<Option<String>, _>("speaker_key")
            .map_err(db::sql_error)?;
        let voice_revision_id = row
            .try_get::<String, _>("voice_revision_id")
            .map_err(db::sql_error)?;
        if super::project_config::role_voice(config, speaker_key.as_deref())?
            != voice_revision_id.as_str()
        {
            return Err("Audiobook paragraph voice differs from its role binding".into());
        }
    }
    Ok(())
}
