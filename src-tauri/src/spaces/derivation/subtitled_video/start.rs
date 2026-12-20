use serde_json::Value;
use sqlx::SqlitePool;

use super::{
    preparation::{PreparedSubtitles, SubtitleVideoSource},
    RenderSubtitledVideoRequest,
};
use crate::spaces::derivation::inputs;
use crate::spaces::derivation::pending_output;
use crate::spaces::{assets::transcription, db};

pub async fn start(
    pool: &SqlitePool,
    request: &RenderSubtitledVideoRequest,
    authority: &crate::spaces::derivation::contracts::ExecutionAuthority,
) -> Result<SubtitleVideoSource, String> {
    validate_derivation_id(&request.id)?;
    let mut tx = db::begin_write(pool).await?;
    authority.require_active(&mut *tx).await?;
    crate::spaces::knowledge::validation::validate_same_space_node(
        &mut tx,
        &request.space_id,
        &request.source_node_id,
        &request.output_node_id,
    )
    .await?;
    let video =
        load_node_content(&mut tx, &request.space_id, &request.source_node_id, "video").await?;
    if video.get("sourceRevision").and_then(Value::as_str) != Some(request.source_revision.as_str())
    {
        return Err("Video source changed before subtitle creation".into());
    }
    let output =
        load_node_content(&mut tx, &request.space_id, &request.output_node_id, "video").await?;
    pending_output::validate_separate_asset(&output, required_string(&video, "assetPath")?)?;
    let subtitles = automatic_subtitles(&video, &request.source_revision)?;
    let captured_inputs = [inputs::DerivationInput {
        node_id: &request.source_node_id,
        role: "primary",
        source_revision: &request.knowledge_revision,
        revision_basis: inputs::RevisionBasis::Knowledge,
    }];
    let engine = match &subtitles {
        PreparedSubtitles::Ready(_) => "ffmpeg:libass+platform-h264".to_owned(),
        PreparedSubtitles::Recognize => {
            format!(
                "{}+ffmpeg:libass+platform-h264",
                transcription::engine_id(request.transcription_model)?
            )
        }
    };
    let source = SubtitleVideoSource {
        path: required_string(&video, "assetPath")?.into(),
        frame_size: video_frame_size(&video),
        subtitles,
    };
    let now = crate::foundation::clock::unix_time_millis()?;
    sqlx::query("INSERT INTO spaces_knowledge_derivations(id,space_id,output_node_id,action_kind,action_version,engine,status,created_at,updated_at) VALUES($1,$2,$3,$4,1,$5,'running',$6,$6)")
        .bind(&request.id).bind(&request.space_id).bind(&request.output_node_id).bind("add-video-subtitles").bind(engine).bind(now)
        .execute(&mut *tx).await.map_err(db::sql_error)?;
    inputs::insert(&mut tx, &request.id, &captured_inputs).await?;
    tx.commit().await.map_err(db::sql_error)?;
    Ok(source)
}

async fn load_node_content(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    space_id: &str,
    node_id: &str,
    kind: &str,
) -> Result<Value, String> {
    let encoded: String = sqlx::query_scalar("SELECT data FROM spaces_nodes WHERE id=$1 AND space_id=$2 AND kind=$3 AND deleted_at IS NULL")
        .bind(node_id).bind(space_id).bind(kind).fetch_optional(&mut **tx).await.map_err(db::sql_error)?
        .ok_or_else(|| format!("{kind} source is unavailable"))?;
    serde_json::from_str(&encoded).map_err(db::json_error)
}

fn video_frame_size(video: &Value) -> Option<(u32, u32)> {
    let w = video.get("intrinsicWidth").and_then(Value::as_u64)?;
    let h = video.get("intrinsicHeight").and_then(Value::as_u64)?;
    Some((u32::try_from(w).ok()?, u32::try_from(h).ok()?))
}

fn has_glued_latin_words(cues: &[knovum_media::media::transcript::SubtitleCue]) -> bool {
    cues.iter().any(|cue| {
        let mut run = 0usize;
        for ch in cue.text.chars() {
            if ch.is_ascii_alphabetic() {
                run += 1;
                if run >= 22 {
                    return true;
                }
            } else {
                run = 0;
            }
        }
        false
    })
}

pub(super) fn automatic_subtitles(
    video: &Value,
    source_revision: &str,
) -> Result<PreparedSubtitles, String> {
    let Some(knowledge) = video.get("mediaKnowledge") else {
        return Ok(PreparedSubtitles::Recognize);
    };
    if knowledge.get("sourceRevision").and_then(Value::as_str) != Some(source_revision)
        || knowledge.get("schemaVersion").and_then(Value::as_u64) != Some(1)
    {
        return Err("Video knowledge does not match the current source".into());
    }
    match knowledge.pointer("/transcript/subtitleCues") {
        Some(cues_value) => {
            let duration_ms = knowledge
                .pointer("/transcript/durationMs")
                .and_then(Value::as_u64)
                .ok_or("Video transcript duration is unavailable")?;
            let mut cues: Vec<knovum_media::media::transcript::SubtitleCue> =
                serde_json::from_value(cues_value.clone())
                    .map_err(|error| format!("Subtitle cues are invalid: {error}"))?;
            // Repair cues stored before word-spacing preservation by rebuilding them directly from
            // the transcript's own spaced segments and word timestamps.
            if has_glued_latin_words(&cues) {
                if let Some(segments_value) = knowledge.pointer("/transcript/segments") {
                    if let Ok(segments) = serde_json::from_value::<
                        Vec<knovum_media::media::transcript::NormalizedTranscriptSegment>,
                    >(segments_value.clone())
                    {
                        let rebuilt =
                            knovum_media::media::transcript::cues_from_segments(&segments);
                        if !rebuilt.is_empty() {
                            cues = rebuilt;
                        }
                    }
                }
            }
            Ok(PreparedSubtitles::Ready(super::ass::from_cues(
                &cues,
                duration_ms,
                video_frame_size(video),
            )?))
        }
        None => Ok(PreparedSubtitles::Recognize),
    }
}

fn validate_derivation_id(derivation_id: &str) -> Result<(), String> {
    if derivation_id.is_empty()
        || derivation_id.len() > 64
        || !derivation_id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
    {
        return Err("Subtitle derivation job id is invalid".into());
    }
    Ok(())
}

fn required_string<'a>(value: &'a Value, key: &str) -> Result<&'a str, String> {
    value
        .get(key)
        .and_then(Value::as_str)
        .filter(|text| !text.is_empty())
        .ok_or_else(|| format!("Video {key} is unavailable"))
}
