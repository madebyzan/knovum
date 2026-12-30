use std::sync::Arc;

use axum::{
    body::Body,
    extract::{Query, State},
    http::{Request, StatusCode},
    response::Response,
};
use serde::Deserialize;
use serde_json::json;

use super::super::super::{contracts::GatewayAuditOutcome, http_state::GatewayHttpState};
use super::super::http::{extract_bridge_auth, BridgeRejection};
use super::context::{authenticate_publish, PublishAccess};
use crate::spaces::{
    db,
    publishing::{
        contracts::PublishDeliveryChannel,
        metrics::sync::start_metrics_sync_for_spaces,
        platform::SocialPlatformId,
        records::{projection::build_publish_records_feed, repository::list_records},
        requests::ListPublishRecordsRequest,
    },
};

const DEFAULT_BRIDGE_RECORDS_LIMIT: usize = 20;
const MAX_BRIDGE_RECORDS_LIMIT: usize = 100;
const MAX_OVERVIEW_SCAN_LIMIT: u32 = 300;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(in crate::local_gateway::bridge) struct PublishRecordsQuery {
    #[serde(default)]
    limit: Option<usize>,
    #[serde(default)]
    platform_id: Option<String>,
}

pub(in crate::local_gateway::bridge) async fn list_records_handler(
    State(state): State<Arc<GatewayHttpState>>,
    Query(query): Query<PublishRecordsQuery>,
    request: Request<Body>,
) -> Result<Response, BridgeRejection> {
    let auth = extract_bridge_auth(&state, &request);
    let ctx = authenticate_publish(&state, auth, PublishAccess::Read).await?;
    let platform_id = match query.platform_id.as_deref().map(str::trim) {
        None | Some("") => None,
        Some(raw) => Some(
            SocialPlatformId::parse(raw)
                .map_err(|msg| ctx.err(StatusCode::BAD_REQUEST, "invalid-platform", &msg))?,
        ),
    };
    let limit = query
        .limit
        .unwrap_or(DEFAULT_BRIDGE_RECORDS_LIMIT)
        .clamp(1, MAX_BRIDGE_RECORDS_LIMIT);
    let pool = db::pool(ctx.app)
        .await
        .map_err(|e| ctx.internal("publish-db-unavailable", &e))?;
    let records = list_records(
        pool,
        &ListPublishRecordsRequest {
            space_id: None,
            node_id: None,
            platform_id,
            limit: Some(MAX_OVERVIEW_SCAN_LIMIT),
        },
    )
    .await
    .map_err(|e| ctx.internal("publish-records-list-failed", &e))?;
    let allowed = ctx.client.allowed_space_set();
    let feed = build_publish_records_feed(records, allowed.as_ref(), limit);
    Ok(ctx.ok(json!(feed)))
}

pub(in crate::local_gateway::bridge) async fn trigger_metrics_sync_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Result<Response, BridgeRejection> {
    let auth = extract_bridge_auth(&state, &request);
    let ctx = authenticate_publish(&state, auth, PublishAccess::Mutate).await?;
    let allowed = ctx.client.allowed_space_set();
    let update = start_metrics_sync_for_spaces(
        ctx.app,
        allowed.as_ref(),
        PublishDeliveryChannel::BrowserExtension,
    )
    .await
    .map_err(|e| ctx.internal("publish-metrics-sync-failed", &e))?;
    ctx.audit(
        &state,
        None,
        GatewayAuditOutcome::Ok,
        Some("metrics_sync_triggered"),
    )
    .await;
    Ok(ctx.ok(json!({ "update": update })))
}
