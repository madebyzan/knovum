use std::collections::HashSet;

use sqlx::{Row, Sqlite, SqlitePool, Transaction};
use tauri::{AppHandle, Emitter};
use uuid::Uuid;

use super::{contracts::CaptureOutcome, payload::PreparedCapture, url_normalize::normalize_url};
use crate::{
    foundation::app_error::AppError,
    spaces::{
        db,
        knowledge::events::EventActor,
        nodes::{self, contracts::InsertNode},
        structure::{self, SizingMode},
    },
};

pub(super) struct CommitCaptureParams<'a> {
    pub(super) space_id: &'a str,
    pub(super) section_id: Option<&'a str>,
    pub(super) actor_id: &'a str,
    pub(super) mutation_id: Option<&'a str>,
    pub(super) request_digest: &'a str,
    pub(super) source_website_url: Option<&'a str>,
}

pub(super) async fn finalize_prepared_capture(
    app: &AppHandle,
    pool: &SqlitePool,
    prepared: PreparedCapture,
    params: CommitCaptureParams<'_>,
    dedup_url: Option<&str>,
) -> Result<CaptureOutcome, AppError> {
    let created_asset = prepared.created_asset_path.clone();
    let commit_result = async {
        let now = crate::foundation::clock::unix_time_millis()?;
        let mut tx = db::begin_write(pool).await?;
        if let Some(key) = params.mutation_id {
            if let Some(mut previous) = structure::receipts::find_typed::<CaptureOutcome>(
                &mut tx,
                key,
                params.request_digest,
            )
            .await?
            {
                previous.already_exists = true;
                return Ok((previous, false));
            }
        }
        if let Some(normalized_url) = dedup_url {
            if let Some(existing) =
                find_duplicate_website_in_tx(&mut tx, params.space_id, normalized_url).await?
            {
                return Ok((existing, false));
            }
        }
        let outcome = commit_prepared(&mut tx, prepared, &params, now).await?;
        tx.commit().await.map_err(db::sql_error)?;
        Ok::<_, AppError>((outcome, true))
    }
    .await;

    match commit_result {
        Ok((outcome, committed_new)) => {
            if !committed_new {
                cleanup_asset(created_asset).await;
            } else {
                let _ = app.emit(
                    crate::foundation::tauri_events::SPACES_EXTERNAL_CHANGED,
                    params.space_id,
                );
            }
            Ok(outcome)
        }
        Err(error) => {
            cleanup_asset(created_asset).await;
            Err(error)
        }
    }
}

pub(crate) async fn find_duplicate_website_in_tx(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    normalized_url: &str,
) -> Result<Option<CaptureOutcome>, AppError> {
    let rows = sqlx::query(
        "SELECT id, \
                json_extract(data, '$.title') AS title, \
                json_extract(data, '$.url') AS url, \
                json_extract(data, '$.canonicalUrl') AS canonical_url, \
                json_extract(data, '$.knowledgeRevision') AS knowledge_revision \
         FROM spaces_nodes \
         WHERE space_id=$1 AND kind='website' AND deleted_at IS NULL \
         ORDER BY updated_at DESC",
    )
    .bind(space_id)
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    for row in rows {
        let url: Option<String> = row.try_get("url").map_err(db::sql_error)?;
        let canonical: Option<String> = row.try_get("canonical_url").map_err(db::sql_error)?;
        let matches = [url.as_deref(), canonical.as_deref()]
            .into_iter()
            .flatten()
            .filter_map(|candidate| normalize_url(candidate).ok())
            .any(|candidate| candidate == normalized_url);
        if matches {
            return Ok(Some(CaptureOutcome {
                node_id: row.try_get("id").map_err(db::sql_error)?,
                space_id: space_id.to_owned(),
                kind: "website".into(),
                title: row
                    .try_get::<Option<String>, _>("title")
                    .map_err(db::sql_error)?
                    .unwrap_or_default(),
                already_exists: true,
                edit_revision: None,
                knowledge_revision: row.try_get("knowledge_revision").map_err(db::sql_error)?,
            }));
        }
    }
    Ok(None)
}

async fn commit_prepared(
    tx: &mut Transaction<'_, Sqlite>,
    prepared: PreparedCapture,
    params: &CommitCaptureParams<'_>,
    now: i64,
) -> Result<CaptureOutcome, AppError> {
    let (mut snapshot, revision) =
        structure::repository::load_in_transaction(tx, params.space_id).await?;
    let (x, y) = if let Some(sec_id) = params.section_id {
        let empty = HashSet::new();
        structure::place_in_section(&snapshot, sec_id, prepared.width, prepared.height, &empty)?
    } else {
        structure::place_new_content(
            &snapshot.structure,
            &snapshot.layouts,
            prepared.width,
            prepared.height,
        )?
    };
    let node_id = Uuid::new_v4().to_string();
    let mut node = InsertNode {
        id: node_id.clone(),
        kind: prepared.kind.into(),
        initial_x: x,
        initial_y: y,
        width: prepared.width,
        height: prepared.height,
        sizing_mode: SizingMode::Content,
        appearance: None,
        file_subpath: None,
        data: prepared.data,
        source_chunks: Vec::new(),
    };
    crate::spaces::knowledge::validation::normalize_node(
        tx,
        params.space_id,
        &node.kind,
        &mut node.data,
    )
    .await?;
    let before = structure::history::capture(tx, params.space_id, &snapshot).await?;
    let selection = structure::creation::append_content(
        &mut snapshot,
        std::slice::from_ref(&node),
        params.section_id,
    )?;
    if let Some(sec_id) = params.section_id {
        structure::expand_section_frame_to_children(&mut snapshot, sec_id)?;
    }
    nodes::insert_rows_with_actor(
        tx,
        params.space_id,
        std::slice::from_ref(&node),
        EventActor::new("external_agent", Some(params.actor_id)),
        now,
    )
    .await?;
    if let Some(source_url) = params.source_website_url {
        if let Some(website) = find_duplicate_website_in_tx(tx, params.space_id, source_url).await?
        {
            crate::spaces::derivation::relations::derives_from(
                tx,
                params.space_id,
                &node_id,
                &website.node_id,
                "Captured web selection excerpted from this webpage",
                now,
            )
            .await?;
        }
    }
    let edit_revision = structure::repository::save_in_transaction(
        tx,
        params.space_id,
        revision,
        None,
        &mut snapshot,
    )
    .await?;
    let after = structure::history::capture(tx, params.space_id, &snapshot).await?;
    structure::history::record(tx, params.space_id, &before, &after).await?;
    let outcome = CaptureOutcome {
        node_id,
        space_id: params.space_id.to_owned(),
        kind: prepared.kind.into(),
        title: prepared.title,
        already_exists: false,
        edit_revision: Some(edit_revision),
        knowledge_revision: node.data["knowledgeRevision"].as_str().map(str::to_owned),
    };
    if let Some(key) = params.mutation_id {
        structure::receipts::insert_typed(
            tx,
            key,
            params.space_id,
            params.request_digest,
            edit_revision,
            &selection,
            &outcome,
        )
        .await?;
    }
    nodes::touch_updated_at(tx, params.space_id, now).await?;
    Ok(outcome)
}

pub(crate) async fn cleanup_asset(path: Option<String>) {
    let Some(asset_path) = path else {
        return;
    };
    let _ = crate::foundation::blocking::run(move || {
        let _ = std::fs::remove_file(asset_path);
        Ok::<_, String>(())
    })
    .await;
}
