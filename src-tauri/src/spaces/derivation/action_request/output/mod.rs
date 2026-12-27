use serde_json::{json, Map, Value};
use tauri::AppHandle;

use super::inputs::ResolvedInputs;
use crate::foundation::app_error::AppError;
use crate::spaces::actions::SpaceActionInputRole;
use crate::spaces::derivation::pending_output::{
    self, NodeState, OutputPlacement, PendingOutput, PLACEHOLDER,
};
use crate::spaces::derivation::placement::OutputFrame;

mod image;
mod video;

/// A single-source transform reads one pinned source, so its request is that pin and nothing else.
pub(super) fn pin_single_source(
    action_id: &str,
    inputs: &ResolvedInputs,
    request: &mut Map<String, Value>,
) -> Result<(), AppError> {
    let definition = crate::spaces::actions::require(action_id)?;
    if definition.input_roles == [SpaceActionInputRole::Image] {
        image::request(inputs, request)?;
    }
    if action_id == "add-video-subtitles" {
        video::subtitled_video_request(inputs, request)?;
    }
    Ok(())
}

/// Reserves the canvas node an Action publishes into and returns its id; an Action that publishes
/// no node reserves nothing.
pub(super) async fn reserve(
    app: &AppHandle,
    space_id: &str,
    action_id: &str,
    parameters: &Value,
    inputs: &ResolvedInputs,
    frame: Option<OutputFrame>,
    authority: &crate::spaces::derivation::contracts::ExecutionAuthority,
) -> Result<Option<String>, AppError> {
    let Some(output) = build_pending_output_content(app, action_id, parameters, inputs)? else {
        return Ok(None);
    };
    let node_id = format!("{}-output", authority.run_id);
    // A retry of this Run finds its output already reserved, and reserving is what rejects an
    // output a person has deleted meanwhile, so both answers come from one place.
    match pending_output::node_state(crate::spaces::db::pool(app).await?, space_id, &node_id)
        .await?
    {
        NodeState::Live => return Ok(Some(node_id)),
        NodeState::Deleted => return Err(pending_output::OUTPUT_DELETED.into()),
        NodeState::Absent => {}
    }
    pending_output::reserve(
        app,
        space_id,
        vec![PendingOutput {
            node_id: node_id.clone(),
            kind: output.kind,
            data: output.data,
            placement: frame.map_or(
                OutputPlacement::Derived(PLACEHOLDER),
                OutputPlacement::Framed,
            ),
        }],
        &inputs
            .nodes
            .iter()
            .map(|node| node.id.clone())
            .collect::<Vec<_>>(),
        output.lineage,
        authority,
    )
    .await?;
    Ok(Some(node_id))
}

/// The content an Action reserves for its output, and why that output derives from its inputs.
/// One place decides both: the lineage is recorded with the node, so it cannot describe something
/// the output is not.
struct PendingOutputContent {
    kind: &'static str,
    data: Value,
    lineage: &'static str,
}

fn build_pending_output_content(
    app: &AppHandle,
    action_id: &str,
    parameters: &Value,
    inputs: &ResolvedInputs,
) -> Result<Option<PendingOutputContent>, AppError> {
    let title = title(parameters, inputs)?;
    if crate::spaces::actions::is_image_transform(action_id) {
        return Ok(Some(PendingOutputContent {
            kind: "image",
            data: generated_image_content(app, &title)?,
            lineage: image_transform_lineage(action_id)?,
        }));
    }
    let output = match action_id {
        "generate-document" => {
            let output_format: crate::spaces::actions::catalog::parameters::DocumentOutputFormat =
                match parameters.get("outputFormat") {
                    Some(value) => serde_json::from_value(value.clone())
                        .map_err(crate::spaces::db::json_error)?,
                    None => Default::default(),
                };
            match output_format.render_format() {
                None => PendingOutputContent {
                    kind: "markdown",
                    data: json!({
                        "kind":"markdown","title":title,"text":"","derivationState":"pending"
                    }),
                    lineage: "Grounded document generated from selected knowledge",
                },
                Some(render_format) => PendingOutputContent {
                    kind: "file",
                    data: super::super::document_rendering::pending_file_payload(
                        app,
                        "generated",
                        &title,
                        render_format,
                    )?,
                    lineage: "Grounded document generated from selected knowledge",
                },
            }
        }
        "render-document" => {
            let format: crate::spaces::actions::catalog::parameters::RenderDocumentFormat =
                serde_json::from_value(parameters.get("format").cloned().ok_or_else(|| {
                    AppError::action_input_invalid("render-document requires format")
                })?)
                .map_err(crate::spaces::db::json_error)?;
            PendingOutputContent {
                kind: "file",
                data: super::super::document_rendering::pending_file_payload(
                    app, "rendered", &title, format,
                )?,
                lineage: "Document rendered from selected Space content",
            }
        }
        "translate-document" => {
            let render_format = inputs.nodes.first().and_then(|source| {
                super::super::document_translation::output_format_for_source(
                    &source.kind,
                    &source.data,
                )
            });
            match render_format {
                None => PendingOutputContent {
                    kind: "markdown",
                    data: json!({
                        "kind":"markdown","title":title,"text":"","derivationState":"pending"
                    }),
                    lineage: "Document translated from source node",
                },
                Some(render_format) => PendingOutputContent {
                    kind: "file",
                    data: super::super::document_rendering::pending_file_payload(
                        app,
                        "translated",
                        &title,
                        render_format,
                    )?,
                    lineage: "Document translated from source node",
                },
            }
        }
        "generate-image" => PendingOutputContent {
            kind: "image",
            data: generated_image_content(app, &title)?,
            lineage: "Image generated from selected knowledge",
        },
        "split-image-layers" => PendingOutputContent {
            kind: "image",
            data: generated_image_content(app, &title)?,
            lineage: super::super::image_layers::SET.lineage,
        },
        "slice-sticker-sheet" => PendingOutputContent {
            kind: "image",
            data: generated_image_content(app, &title)?,
            lineage: super::super::sticker_sheet::SET.lineage,
        },
        "generate-video" => PendingOutputContent {
            kind: "video",
            data: json!({
                "kind":"video","title":title,"fileName":format!("{title}.mp4"),
                "assetPath": super::super::output_paths::reserve(app, "generated", "mp4")?,
                "processingState":"processing"
            }),
            lineage: "Video generated from selected knowledge",
        },
        "add-video-subtitles" => PendingOutputContent {
            kind: "video",
            data: video::build_subtitled_video_content(app, &title)?,
            lineage: "Subtitle video created from source video knowledge",
        },
        "import-media" => {
            let media_kind: crate::spaces::actions::catalog::parameters::ImportMediaKind =
                match parameters.get("kind") {
                    Some(value) => serde_json::from_value(value.clone())
                        .map_err(crate::spaces::db::json_error)?,
                    None => Default::default(),
                };
            let (node_kind, ext) = match media_kind {
                crate::spaces::actions::catalog::parameters::ImportMediaKind::Video => {
                    ("video", "mp4")
                }
                crate::spaces::actions::catalog::parameters::ImportMediaKind::Audio => {
                    ("audio", "m4a")
                }
            };
            PendingOutputContent {
                kind: node_kind,
                data: json!({
                    "kind": node_kind,
                    "title": title,
                    "fileName": format!("{title}.{ext}"),
                    "assetPath": super::super::output_paths::reserve(app, "imported", ext)?,
                    "processingState": "processing"
                }),
                lineage: "Media acquired from streaming URL",
            }
        }
        _ => return Ok(None),
    };
    Ok(Some(output))
}

/// Why a transformed picture derives from its source, in the words of the transform that was asked
/// for. The transform is chosen by the Action, so the Action names the lineage; an image transform
/// the engine cannot explain is a gap rather than a default.
fn image_transform_lineage(action_id: &str) -> Result<&'static str, AppError> {
    match action_id {
        "upscale-image" => Ok("Image upscaled from source image"),
        "generate-image-angle" => Ok("View generated from source image"),
        "remove-image-object" => Ok("Object removed and background completed from source image"),
        "remove-image-background" => Ok("Background removed from source image"),
        "extract-image-selection" => Ok("Selection extracted from source image"),
        "generate-image-depth" => Ok("Relative inverse depth estimated from source image"),
        _ => Err(format!("Image transform {action_id} states no lineage").into()),
    }
}

fn generated_image_content(app: &AppHandle, title: &str) -> Result<Value, AppError> {
    Ok(json!({
        "kind":"image","title":title,"fileName":format!("{title}.png"),
        "assetPath": super::super::output_paths::reserve(app, "generated", "png")?,
        "processingState":"processing"
    }))
}

fn title(parameters: &Value, inputs: &ResolvedInputs) -> Result<String, AppError> {
    if let Some(explicit) = parameters
        .get("title")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|title| !title.is_empty())
    {
        return Ok(explicit.to_owned());
    }
    if let Some(from_input) = inputs
        .nodes
        .first()
        .and_then(|node| node.data.get("title"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|title| !title.is_empty())
    {
        return Ok(from_input.to_owned());
    }
    if let Some(url_str) = parameters
        .get("url")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        let label = reqwest::Url::parse(url_str)
            .ok()
            .and_then(|parsed| {
                parsed
                    .host_str()
                    .map(|host| host.trim_start_matches("www.").to_owned())
            })
            .filter(|host| !host.is_empty())
            .unwrap_or_else(|| "media".to_owned());
        return Ok(format!("Imported {label}"));
    }
    Err(AppError::action_input_invalid("output title is required"))
}
