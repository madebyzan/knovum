use crate::{
    foundation::desktop_tasks::{DesktopTask, DesktopTaskCategory, DesktopTaskState},
    spaces::db,
};
use sqlx::{Row, SqlitePool};

fn map_enrichment_category(job_type: &str) -> DesktopTaskCategory {
    match job_type {
        "transcribe_media" | "diarize_media_transcript" => DesktopTaskCategory::AudioTranscription,
        "parse_document" => DesktopTaskCategory::DocumentParsing,
        "recognize_text" => DesktopTaskCategory::TextRecognition,
        _ => DesktopTaskCategory::VisualAnalysis,
    }
}

pub(crate) async fn snapshot(pool: &SqlitePool) -> Result<Vec<DesktopTask>, String> {
    let cutoff = crate::foundation::clock::unix_time_millis()? - 600_000;
    let rows = sqlx::query(
        "SELECT j.id, j.space_id, s.title AS space_title, j.node_id, j.job_type, j.status, j.created_at \
         FROM spaces_enrichment_jobs j \
         LEFT JOIN spaces s ON s.id = j.space_id \
         WHERE j.status IN ('pending','running','awaiting_configuration') \
         UNION \
         SELECT j.id, j.space_id, s.title AS space_title, j.node_id, j.job_type, j.status, j.created_at \
         FROM spaces_enrichment_jobs j \
         LEFT JOIN spaces s ON s.id = j.space_id \
         WHERE j.updated_at > $1",
    )
    .bind(cutoff)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    rows.iter()
        .map(|row| {
            let status: String = row.try_get("status").map_err(db::sql_error)?;
            let job_type: String = row.try_get("job_type").map_err(db::sql_error)?;
            let space_id: String = row.try_get("space_id").map_err(db::sql_error)?;
            let category = map_enrichment_category(&job_type);
            let batch_key = matches!(
                category,
                DesktopTaskCategory::AudioTranscription
                    | DesktopTaskCategory::DocumentParsing
                    | DesktopTaskCategory::TextRecognition
            )
            .then(|| format!("enrichment:{space_id}"));
            Ok(DesktopTask {
                id: row.try_get("id").map_err(db::sql_error)?,
                state: match status.as_str() {
                    "pending" => DesktopTaskState::Queued,
                    "running" => DesktopTaskState::Running,
                    "awaiting_configuration" => DesktopTaskState::Attention,
                    "succeeded" => DesktopTaskState::Succeeded,
                    "failed" => DesktopTaskState::Failed,
                    "cancelled" => DesktopTaskState::Cancelled,
                    _ => return Err("invalid enrichment task state".into()),
                },
                progress: None,
                started_at: row.try_get("created_at").map_err(db::sql_error)?,
                category,
                space_id: Some(space_id),
                space_title: row.try_get("space_title").map_err(db::sql_error)?,
                node_id: row.try_get("node_id").map_err(db::sql_error)?,
                conversation_id: None,
                batch_key,
            })
        })
        .collect()
}
