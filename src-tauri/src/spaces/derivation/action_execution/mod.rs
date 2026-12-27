use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::{Map, Value};
use tauri::{ipc::Channel, AppHandle};

pub(crate) use super::contracts::ExecutionAuthority;
use super::{
    document_rendering, document_translation, grounded_document, media_import, subtitled_video,
    video_generation, visualization,
};
use crate::foundation::app_error::AppError;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Handler {
    Text,
    DocumentRender,
    DocumentTranslation,
    MediaImport,
    Image,
    Video,
    Subtitles,
    ImageTransform,
    ImageLayers,
    StickerSheet,
}

fn handler(action_id: &str) -> Option<Handler> {
    if crate::spaces::actions::is_image_transform(action_id) {
        return Some(Handler::ImageTransform);
    }
    match action_id {
        "generate-document" => Some(Handler::Text),
        "render-document" => Some(Handler::DocumentRender),
        "translate-document" => Some(Handler::DocumentTranslation),
        "import-media" => Some(Handler::MediaImport),
        "generate-image" => Some(Handler::Image),
        "generate-video" => Some(Handler::Video),
        "add-video-subtitles" => Some(Handler::Subtitles),
        "split-image-layers" => Some(Handler::ImageLayers),
        "slice-sticker-sheet" => Some(Handler::StickerSheet),
        _ => None,
    }
}

#[cfg(test)]
pub(crate) fn has_handler(action_id: &str) -> bool {
    handler(action_id).is_some()
}

pub(crate) async fn execute(
    app: &AppHandle,
    action_id: &str,
    space_id: &str,
    parameters: &Value,
    inputs: &Value,
    authority: ExecutionAuthority,
    cancellation: &tokio_util::sync::CancellationToken,
) -> Result<Value, AppError> {
    let prepared =
        super::action_request::prepare(app, action_id, space_id, parameters, inputs, &authority)
            .await?;
    let _ = tauri::Emitter::emit(
        app,
        crate::foundation::tauri_events::SPACES_EXTERNAL_CHANGED,
        space_id,
    );
    let request = request_value(
        action_id,
        &authority.run_id,
        space_id,
        parameters,
        &prepared,
    )?;
    let _activity = crate::spaces::runs::live_activity::track(&authority.run_id);
    let stages = || crate::spaces::runs::live_activity::stage_channel(authority.run_id.clone());
    let outcome = match handler(action_id) {
        Some(Handler::ImageTransform) => Ok(serialize(
            super::image_operations::derive_for_action(
                app.clone(),
                decode(request)?,
                stages(),
                &authority,
                cancellation,
            )
            .await?,
        )?),
        Some(Handler::Text) => Ok(serialize(
            grounded_document::generate_for_action(
                authority.clone(),
                app.clone(),
                decode(request)?,
                stages(),
                cancellation,
            )
            .await?,
        )?),
        Some(Handler::DocumentRender) => Ok(serialize(
            document_rendering::render_for_action(
                authority.clone(),
                app.clone(),
                decode(request)?,
                stages(),
                cancellation,
            )
            .await?,
        )?),
        Some(Handler::DocumentTranslation) => Ok(serialize(
            document_translation::translate_for_action(
                authority.clone(),
                app.clone(),
                decode(request)?,
                stages(),
                cancellation,
            )
            .await?,
        )?),
        Some(Handler::MediaImport) => Ok(serialize(
            media_import::import_for_action(
                authority.clone(),
                app.clone(),
                decode(request)?,
                stages(),
                cancellation,
            )
            .await?,
        )?),
        Some(Handler::Image) => Ok(serialize(
            visualization::generate_for_action(
                authority.clone(),
                app.clone(),
                decode(image_request(request)?)?,
                stages(),
                cancellation,
            )
            .await?,
        )?),
        Some(Handler::Video) => Ok(serialize(
            video_generation::generate_for_action(
                authority.clone(),
                app.clone(),
                decode(request)?,
                stages(),
                cancellation,
            )
            .await?,
        )?),
        Some(Handler::Subtitles) => Ok(serialize(
            subtitled_video::render_for_action(
                authority.clone(),
                app.clone(),
                decode(request)?,
                subtitle_progress_channel(authority.run_id.clone()),
                cancellation,
            )
            .await?,
        )?),
        Some(Handler::ImageLayers) => Ok(serialize(
            super::image_layers::split_for_action(app, decode(request)?, &authority, cancellation)
                .await?,
        )?),
        Some(Handler::StickerSheet) => Ok(serialize(
            super::sticker_sheet::slice_for_action(app, decode(request)?, &authority, cancellation)
                .await?,
        )?),
        None => Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::OperationFailed,
            format!("Durable Action {action_id} has no registered handler"),
        )),
    };
    let _ = tauri::Emitter::emit(
        app,
        crate::foundation::tauri_events::SPACES_EXTERNAL_CHANGED,
        space_id,
    );
    outcome
}

fn request_value(
    action_id: &str,
    run_id: &str,
    space_id: &str,
    parameters: &Value,
    inputs: &Value,
) -> Result<Value, AppError> {
    let mut request = match inputs {
        Value::Object(values) => values.clone(),
        Value::Array(values) => Map::from_iter([("inputs".into(), Value::Array(values.clone()))]),
        Value::Null => Map::new(),
        _ => {
            return Err(AppError::action_input_invalid(
                "inputs must be an object or array",
            ))
        }
    };
    let values = parameters
        .as_object()
        .ok_or_else(|| AppError::action_input_invalid("parameters must be an object"))?;
    for (key, value) in values {
        if key != "title"
            || matches!(
                action_id,
                "render-document" | "translate-document" | "import-media"
            )
        {
            request.insert(key.clone(), value.clone());
        }
    }
    request.insert("id".into(), run_id.into());
    request.insert("spaceId".into(), space_id.into());
    Ok(Value::Object(request))
}

fn image_request(mut request: Value) -> Result<Value, AppError> {
    let values = request
        .as_object_mut()
        .ok_or_else(|| AppError::action_input_invalid("request must be an object"))?;
    if let Some(prompt) = values.remove("prompt") {
        if !prompt.is_null() && !values.contains_key("intent") {
            values.insert("intent".into(), prompt);
        }
    }
    if !values.contains_key("intent") {
        values.insert(
            "intent".into(),
            "Create a companion image for the selected document".into(),
        );
    }
    Ok(request)
}

fn decode<T: DeserializeOwned>(value: Value) -> Result<T, String> {
    serde_json::from_value(value).map_err(crate::spaces::db::json_error)
}

fn serialize<T: Serialize>(value: T) -> Result<Value, String> {
    serde_json::to_value(value).map_err(crate::spaces::db::json_error)
}

fn subtitle_progress_channel(run_id: String) -> Channel<subtitled_video::SubtitledVideoProgress> {
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Payload {
        stage: String,
        progress_pct: u8,
    }
    Channel::new(move |body| {
        if let tauri::ipc::InvokeResponseBody::Json(raw) = body {
            if let Ok(payload) = serde_json::from_str::<Payload>(&raw) {
                crate::spaces::runs::live_activity::set_stage(
                    &run_id,
                    &payload.stage,
                    Some(payload.progress_pct),
                );
            }
        }
        Ok(())
    })
}

#[cfg(test)]
mod tests;
