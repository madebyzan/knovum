use knovum_spaces_knowledge::{
    annotations::{
        self, CreateNodeAnnotationRequest, DeleteNodeAnnotationRequest, ListNodeAnnotationsRequest,
        NodeAnnotation, UpdateNodeAnnotationRequest,
    },
    health,
    object_types::{self, ObjectTypeInput},
    provenance::{self, KnowledgeEventRequest, ProvenanceInput},
    wikilinks::{contracts::NodeWikiLinksProjection, queries as wikilink_queries},
};
use serde_json::Value;
use tauri::{AppHandle, Runtime};

use crate::{foundation::app_error::AppError, spaces::db};

#[tauri::command]
pub async fn list_object_types<R: Runtime>(
    app: AppHandle<R>,
    space_id: String,
) -> Result<Vec<Value>, AppError> {
    let pool = db::pool(&app).await?;
    object_types::list_object_types(pool, space_id).await
}

#[tauri::command]
pub async fn create_object_type<R: Runtime>(
    app: AppHandle<R>,
    input: ObjectTypeInput,
) -> Result<(), AppError> {
    let pool = db::pool(&app).await?;
    object_types::create_object_type(pool, input).await
}

#[tauri::command]
pub async fn update_object_type<R: Runtime>(
    app: AppHandle<R>,
    input: ObjectTypeInput,
) -> Result<(), AppError> {
    let pool = db::pool(&app).await?;
    object_types::update_object_type(pool, input).await
}

#[tauri::command]
pub async fn delete_object_type<R: Runtime>(
    app: AppHandle<R>,
    object_type_id: String,
    space_id: String,
) -> Result<(), AppError> {
    let pool = db::pool(&app).await?;
    object_types::delete_object_type(pool, object_type_id, space_id).await
}

#[tauri::command]
pub async fn list_node_annotations<R: Runtime>(
    app: AppHandle<R>,
    request: ListNodeAnnotationsRequest,
) -> Result<Vec<NodeAnnotation>, AppError> {
    let pool = db::pool(&app).await?;
    annotations::list_node_annotations(pool, request).await
}

#[tauri::command]
pub async fn create_node_annotation<R: Runtime>(
    app: AppHandle<R>,
    request: CreateNodeAnnotationRequest,
) -> Result<NodeAnnotation, AppError> {
    let pool = db::pool(&app).await?;
    annotations::create_node_annotation(pool, request).await
}

#[tauri::command]
pub async fn update_node_annotation<R: Runtime>(
    app: AppHandle<R>,
    request: UpdateNodeAnnotationRequest,
) -> Result<NodeAnnotation, AppError> {
    let pool = db::pool(&app).await?;
    annotations::update_node_annotation(pool, request).await
}

#[tauri::command]
pub async fn delete_node_annotation<R: Runtime>(
    app: AppHandle<R>,
    request: DeleteNodeAnnotationRequest,
) -> Result<(), AppError> {
    let pool = db::pool(&app).await?;
    annotations::delete_node_annotation(pool, request).await
}

#[tauri::command]
pub async fn get_node_wikilinks<R: Runtime>(
    app: AppHandle<R>,
    space_id: String,
    node_id: String,
) -> Result<NodeWikiLinksProjection, AppError> {
    let pool = db::pool(&app).await?;
    Ok(wikilink_queries::load_node_wikilinks(pool, &space_id, &node_id).await?)
}

#[tauri::command]
pub async fn list_provenance<R: Runtime>(
    app: AppHandle<R>,
    space_id: String,
    target_kind: String,
    target_id: String,
) -> Result<Vec<Value>, AppError> {
    let pool = db::pool(&app).await?;
    provenance::list_provenance(pool, space_id, target_kind, target_id).await
}

#[tauri::command]
pub async fn create_provenance<R: Runtime>(
    app: AppHandle<R>,
    input: ProvenanceInput,
) -> Result<(), AppError> {
    let pool = db::pool(&app).await?;
    provenance::create_provenance(pool, input).await
}

#[tauri::command]
pub async fn revoke_provenance<R: Runtime>(
    app: AppHandle<R>,
    provenance_id: String,
) -> Result<(), AppError> {
    let pool = db::pool(&app).await?;
    provenance::revoke_provenance(pool, provenance_id).await
}

#[tauri::command]
pub async fn list_knowledge_events<R: Runtime>(
    app: AppHandle<R>,
    request: KnowledgeEventRequest,
) -> Result<Vec<Value>, AppError> {
    let pool = db::pool(&app).await?;
    provenance::list_knowledge_events(pool, request).await
}

#[tauri::command]
pub async fn list_knowledge_health_issues<R: Runtime>(
    app: AppHandle<R>,
    space_id: String,
) -> Result<Vec<Value>, AppError> {
    let pool = db::pool(&app).await?;
    health::list_knowledge_health_issues(pool, &space_id).await
}
