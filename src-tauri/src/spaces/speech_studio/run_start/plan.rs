use serde_json::json;
use sqlx::{Row, Sqlite, Transaction};

use super::WORKFLOW;
use crate::spaces::{
    authorization::{create_grant, local_user_grant, RunScope},
    db,
    runs::{create_run_in_transaction, NewRun, RunKind},
    speech_studio::{contracts::GenerateSpeechProjectRequest, runtime_identity, steps},
};

pub(super) async fn create(
    tx: &mut Transaction<'_, Sqlite>,
    request: &GenerateSpeechProjectRequest,
    space_id: &str,
    project_type: &str,
    revision_id: &str,
    segments: &[sqlx::sqlite::SqliteRow],
    runtime_digests: &runtime_identity::RuntimeDigests,
) -> Result<(), String> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let scope = RunScope::Space {
        space_id: space_id.to_owned(),
    };
    let grant = local_user_grant(
        uuid::Uuid::new_v4().to_string(),
        scope.clone(),
        Vec::new(),
        now,
    )?;
    let principal = grant.principal.clone();
    create_grant(tx, &grant, now).await?;
    let input = json!({
        "workflow": WORKFLOW,
        "projectId": request.project_id,
        "revisionId": revision_id,
        "expectedRevision": request.expected_revision,
        "projectType": project_type,
        "runtimeDigests": runtime_digests,
    });
    let policy = json!({
        "grantId": grant.grant_id,
        "definition": {"failurePolicy": "stop_run"},
        "workflow": WORKFLOW,
    });
    let chapter_count = if project_type == "audiobook" {
        let mut count = 0_usize;
        let mut previous = None;
        for row in segments {
            let key: Option<String> = row.try_get("chapter_key").map_err(db::sql_error)?;
            if key.as_deref() != previous.as_deref() {
                count += 1;
            }
            previous = key;
        }
        count
    } else {
        0
    };
    let step_count = segments
        .len()
        .checked_add(if project_type == "audiobook" {
            chapter_count
                .checked_add(2)
                .ok_or("Speech Run step count overflow")?
        } else {
            1
        })
        .ok_or("Speech Run step count overflow")?;
    let attempts = i64::try_from(step_count)
        .map_err(|_| "Speech project contains too many segments")?
        .checked_mul(3)
        .ok_or("Speech Run attempt budget overflow")?;
    let budget = json!({"maxParallelism": 1, "maxAttempts": 3, "maxStepAttempts": attempts});
    create_run_in_transaction(
        tx,
        &NewRun {
            id: &request.request_id,
            scope: &scope,
            parent_run_id: None,
            principal: &principal,
            kind: RunKind::Workflow,
            policy_snapshot: &policy,
            input_snapshot: &input,
            budget: &budget,
        },
        now,
    )
    .await?;
    let mut dependencies = Vec::with_capacity(segments.len());
    for row in segments {
        let segment_id: String = row.try_get("id").map_err(db::sql_error)?;
        let ordinal: i64 = row.try_get("ordinal").map_err(db::sql_error)?;
        let node_id = format!("segment:{segment_id}");
        insert_step(
            tx,
            &request.request_id,
            &node_id,
            "speech_segment",
            &[],
            &steps::SegmentStep {
                project_id: request.project_id.clone(),
                revision_id: revision_id.to_owned(),
                segment_id,
                ordinal,
            },
            now,
        )
        .await?;
        dependencies.push(node_id);
    }
    if project_type == "audiobook" {
        let mut chapters: Vec<(String, Vec<String>)> = Vec::new();
        for row in segments {
            let segment_id: String = row.try_get("id").map_err(db::sql_error)?;
            let chapter_key: String = row
                .try_get::<Option<String>, _>("chapter_key")
                .map_err(db::sql_error)?
                .ok_or("Audiobook segment has no chapter key")?;
            if chapters
                .last()
                .is_none_or(|chapter| chapter.0 != chapter_key)
            {
                chapters.push((chapter_key.clone(), Vec::new()));
            }
            chapters
                .last_mut()
                .ok_or("Audiobook chapter grouping failed")?
                .1
                .push(format!("segment:{segment_id}"));
        }
        let mut chapter_nodes = Vec::with_capacity(chapters.len());
        for (index, (chapter_key, segment_nodes)) in chapters.iter().enumerate() {
            let node_id = format!("chapter:{index}");
            insert_step(
                tx,
                &request.request_id,
                &node_id,
                "speech_chapter_pcm",
                segment_nodes,
                &steps::ChapterStep {
                    project_id: request.project_id.clone(),
                    revision_id: revision_id.to_owned(),
                    revision: request.expected_revision,
                    chapter_key: chapter_key.clone(),
                    chapter_index: index,
                },
                now,
            )
            .await?;
            chapter_nodes.push(node_id);
        }
        let anchor = || steps::RevisionStep {
            project_id: request.project_id.clone(),
            revision_id: revision_id.to_owned(),
            revision: request.expected_revision,
        };
        insert_step(
            tx,
            &request.request_id,
            "loudness",
            "speech_loudness_measurement",
            &chapter_nodes,
            &anchor(),
            now,
        )
        .await?;
        insert_step(
            tx,
            &request.request_id,
            "assembly",
            "speech_audiobook_encode",
            &["loudness".into()],
            &anchor(),
            now,
        )
        .await?;
    } else {
        insert_step(
            tx,
            &request.request_id,
            "assembly",
            "speech_assembly",
            &dependencies,
            &steps::AssemblyStep {
                project_id: request.project_id.clone(),
                revision_id: revision_id.to_owned(),
                revision: request.expected_revision,
                project_type: project_type.to_owned(),
            },
            now,
        )
        .await?;
    }
    sqlx::query("UPDATE spaces_runs SET expanded_steps=? WHERE id=?")
        .bind(i64::try_from(step_count).map_err(|_| "Speech Run step count overflow")?)
        .bind(&request.request_id)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
    Ok(())
}

async fn insert_step(
    tx: &mut Transaction<'_, Sqlite>,
    run_id: &str,
    node_id: &str,
    node_kind: &str,
    dependencies: &[String],
    configuration: &impl serde::Serialize,
    now: i64,
) -> Result<(), String> {
    sqlx::query(
        "INSERT INTO spaces_run_steps(id,run_id,definition_node_id,instance_path,node_kind,recovery_policy,depends_on,configuration,state,state_version,resolved_input,created_at,updated_at) \
         VALUES(?,?,?,?,?,'local_retry',?,?, ?,0,'{}',?,?)",
    )
    .bind(uuid::Uuid::new_v4().to_string())
    .bind(run_id)
    .bind(node_id)
    .bind(node_id)
    .bind(node_kind)
    .bind(sqlx::types::Json(dependencies))
    .bind(sqlx::types::Json(configuration))
    .bind(if dependencies.is_empty() { "ready" } else { "pending" })
    .bind(now)
    .bind(now)
    .execute(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    Ok(())
}
