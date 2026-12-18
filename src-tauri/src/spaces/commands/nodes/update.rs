use crate::foundation::app_error::AppError;
use tauri::{AppHandle, Runtime};

use super::contracts::{UpdateNodesRequest, UpdateNodesResponse};
use crate::spaces::{
    db, knowledge::events, nodes::touch_updated_at,
    structure::node_updates::update_many_in_transaction,
};

pub(in crate::spaces) async fn update_many<R: Runtime>(
    app: &AppHandle<R>,
    mut request: UpdateNodesRequest,
) -> Result<UpdateNodesResponse, AppError> {
    if request.changes.is_empty() {
        return Ok(UpdateNodesResponse {
            nodes: Vec::new(),
            edit_snapshot: None,
            relations: None,
        });
    }
    let pool = db::pool(app).await?;
    let mut tx = db::begin_write(pool).await?;
    for change in &mut request.changes {
        let kind = change.data["kind"]
            .as_str()
            .ok_or("Node kind is required")?
            .to_owned();
        crate::spaces::knowledge::validation::normalize_node(
            &mut tx,
            &request.space_id,
            &kind,
            &mut change.data,
        )
        .await?;
    }
    let now = crate::foundation::clock::unix_time_millis()?;
    let edit_snapshot = update_many_in_transaction(
        &mut tx,
        &request.space_id,
        &request.changes,
        events::EventActor::new("human", None),
        now,
    )
    .await?;
    let has_wikilink_sources = request.changes.iter().any(|change| {
        change.data["kind"]
            .as_str()
            .is_some_and(crate::spaces::knowledge::wikilinks::extract::is_wikilink_source_kind)
    });
    let relations = if has_wikilink_sources {
        Some(
            crate::spaces::knowledge::relations::store::list_in_transaction(
                &mut tx,
                &request.space_id,
            )
            .await?,
        )
    } else {
        None
    };
    touch_updated_at(&mut tx, &request.space_id, now).await?;
    tx.commit().await.map_err(db::sql_error)?;
    Ok(UpdateNodesResponse {
        nodes: request
            .changes
            .into_iter()
            .map(|change| super::contracts::CommittedNodeContent {
                id: change.id,
                data: change.data,
            })
            .collect(),
        edit_snapshot,
        relations,
    })
}
