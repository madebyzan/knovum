use std::path::{Path, PathBuf};

use serde_json::Value;
use tauri::AppHandle;

use super::GenerateVideoRequest;
use crate::external_agents::ExternalAgentKind;
use crate::foundation::scratch_file::ScratchFile;
use crate::spaces::derivation::{
    inputs, pending_output,
    source_inputs::{self, RenderedImage},
};
use crate::spaces::{assets::asset_directory, db};
use knovum_ai::capabilities::video;
use knovum_ai::contracts::ModelExecutionTarget;
use knovum_ai::contracts::TaskExecutionTarget;
use knovum_ai::contracts::{ImageReference, VideoInputMode, VideoTaskInput};

/// An external Agent reads frames from disk and has no model spec to ask, so
/// these are its bounds. A model's own bounds come from `video::model_spec`.
const MAX_REFERENCES: usize = 10;
const MAX_REFERENCE_BYTES: usize = 32 * 1024 * 1024;

pub struct PreparedVideo {
    pub path: String,
    pub provider_prompt: String,
    pub delivery: Delivery,
}

/// The frames travel with the executor that reads them: a model takes rendered
/// pixels inside the task the person asked for, an Agent takes files on disk.
pub enum Delivery {
    Model {
        target: ModelExecutionTarget,
        task: VideoTaskInput<ImageReference>,
    },
    Agent {
        runtime_kind: ExternalAgentKind,
        task: VideoTaskInput<PathBuf>,
        /// The Run owns the rendered files until the Agent is done with them.
        _files: Vec<ScratchFile>,
    },
}

pub async fn start(
    app: &AppHandle,
    request: &GenerateVideoRequest,
    target: &TaskExecutionTarget,
    authority: &crate::spaces::derivation::contracts::ExecutionAuthority,
) -> Result<PreparedVideo, String> {
    validate_request(request)?;
    super::validation::require_decoder(app)?;
    let pool = db::pool(app).await?;
    let asset_directory = asset_directory(app)?;
    let delivery = prepare_delivery(pool, request, target, &asset_directory).await?;
    let mut tx = db::begin_write(pool).await?;
    authority.require_active(&mut *tx).await?;
    source_inputs::pin_for_output(
        &mut tx,
        &request.space_id,
        &request.output_node_id,
        &request.inputs,
    )
    .await?;
    let context = load_context(&mut tx, request).await?;
    let provider_prompt = super::prompt::assemble(&context, &request.prompt)?;
    let path = output(&mut tx, request, &asset_directory).await?;
    persist_start(&mut tx, request, target).await?;
    tx.commit().await.map_err(db::sql_error)?;
    Ok(PreparedVideo {
        path,
        provider_prompt,
        delivery,
    })
}

/// The requested length and frame are the model spec's and the Action schema's
/// claims; what is checked here is the request this module owns.
fn validate_request(request: &GenerateVideoRequest) -> Result<(), String> {
    if request.prompt.trim().is_empty()
        || request.prompt.encode_utf16().count() > 16_000
        || request
            .inputs
            .iter()
            .skip(1)
            .any(|input| input.role != "source")
    {
        return Err("Video generation inputs are invalid".into());
    }
    source_inputs::require_led(&request.inputs)
}

/// Render the frames the requested mode names and hand them to the executor
/// that reads them.
async fn prepare_delivery(
    pool: &sqlx::SqlitePool,
    request: &GenerateVideoRequest,
    target: &TaskExecutionTarget,
    directory: &Path,
) -> Result<Delivery, String> {
    let mode = request.input_mode;
    match target {
        TaskExecutionTarget::Model(model) => {
            // The frames are rendered inside the model's own budget. A model
            // that publishes no budget reads no pictures, and the shared video
            // capability is the one that refuses the mode it was given.
            let spec = video::model_spec(model).map_err(|error| error.message)?;
            let rendered = render(
                pool,
                request,
                directory,
                mode,
                usize::try_from(spec.max_bytes_per_image).unwrap_or(usize::MAX),
            )
            .await?;
            Ok(Delivery::Model {
                target: model.clone(),
                task: task_from_selection(mode, references(rendered))?,
            })
        }
        TaskExecutionTarget::Agent { runtime_kind } => {
            let rendered = render(pool, request, directory, mode, MAX_REFERENCE_BYTES).await?;
            if rendered.len() > MAX_REFERENCES {
                return Err(format!(
                    "Video generation accepts at most {MAX_REFERENCES} reference images"
                ));
            }
            let (paths, files) =
                source_inputs::write_png_files(&rendered, directory, "video-reference").await?;
            Ok(Delivery::Agent {
                runtime_kind: runtime_kind.clone(),
                task: task_from_selection(mode, paths)?,
                _files: files,
            })
        }
    }
}

/// Render the selected images within the budget the executor reads them with. A
/// prompt-only task renders nothing: those sources stay on the text path.
async fn render(
    pool: &sqlx::SqlitePool,
    request: &GenerateVideoRequest,
    directory: &Path,
    mode: VideoInputMode,
    max_bytes_per_image: usize,
) -> Result<Vec<RenderedImage>, String> {
    if mode == VideoInputMode::TextToVideo {
        return Ok(Vec::new());
    }
    source_inputs::render_images(
        pool,
        &request.space_id,
        &request.inputs,
        directory,
        max_bytes_per_image,
    )
    .await
}

fn references(rendered: Vec<RenderedImage>) -> Vec<ImageReference> {
    rendered
        .into_iter()
        .map(|image| ImageReference { png: image.png })
        .collect()
}

/// The task the person asked for, carrying the frames that mode names in
/// selection order. A selection that does not carry them is refused: a mode is
/// never quietly reduced to a smaller one.
pub(super) fn task_from_selection<M>(
    mode: VideoInputMode,
    selected: Vec<M>,
) -> Result<VideoTaskInput<M>, String> {
    Ok(match mode {
        VideoInputMode::TextToVideo => VideoTaskInput::TextToVideo,
        VideoInputMode::ImageToVideo => {
            let [first_frame] = named::<1, M>(mode, selected)?;
            VideoTaskInput::ImageToVideo { first_frame }
        }
        VideoInputMode::FirstLastFrame => {
            let [first_frame, last_frame] = named::<2, M>(mode, selected)?;
            VideoTaskInput::FirstLastFrame {
                first_frame,
                last_frame,
            }
        }
        VideoInputMode::ReferenceImages if selected.is_empty() => {
            return Err(format!(
                "{} takes at least one selected image",
                mode.label()
            ))
        }
        VideoInputMode::ReferenceImages => VideoTaskInput::ReferenceImages { images: selected },
    })
}

/// The frames a mode names, taken from the front of the selection: the first
/// image is the first frame, and a last frame is the second one. A selection
/// that carries more pictures than the mode names is not an error - the extra
/// ones still ground the prompt as sources - but a selection that carries fewer
/// is refused rather than quietly downgraded to a smaller mode.
fn named<const FRAMES: usize, M>(
    mode: VideoInputMode,
    selected: Vec<M>,
) -> Result<[M; FRAMES], String> {
    let carried = selected.len();
    selected
        .into_iter()
        .take(FRAMES)
        .collect::<Vec<_>>()
        .try_into()
        .map_err(|_| {
            format!(
                "{} takes {FRAMES} images; the selection carries {carried}",
                mode.label()
            )
        })
}

async fn load_context(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    request: &GenerateVideoRequest,
) -> Result<String, String> {
    let mut context = String::new();
    for input in &request.inputs {
        let encoded: String = sqlx::query_scalar(
            "SELECT data FROM spaces_nodes WHERE id=$1 AND space_id=$2 AND deleted_at IS NULL",
        )
        .bind(&input.node_id)
        .bind(&request.space_id)
        .fetch_one(&mut **tx)
        .await
        .map_err(db::sql_error)?;
        let data: Value = serde_json::from_str(&encoded).map_err(db::json_error)?;
        let chunks: Vec<String> = sqlx::query_scalar("SELECT text FROM spaces_current_knowledge_chunks WHERE node_id=$1 AND space_id=$2 ORDER BY created_at,id")
            .bind(&input.node_id).bind(&request.space_id).fetch_all(&mut **tx).await.map_err(db::sql_error)?;
        if chunks.is_empty() && data["kind"] != "image" {
            return Err("Video generation requires current knowledge or an image reference for every selected source".into());
        }
        context.push_str(&format!(
            "\nSOURCE {}\n",
            data["title"]
                .as_str()
                .ok_or("Video source title is invalid")?
        ));
        for text in chunks {
            context.push_str(&text);
            context.push('\n');
        }
        if context.len() > 128 * 1024 {
            return Err("Video source context exceeds 128 KiB; select a smaller source set".into());
        }
    }
    Ok(context)
}

async fn output(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    request: &GenerateVideoRequest,
    directory: &Path,
) -> Result<String, String> {
    let encoded: String = sqlx::query_scalar(
        "SELECT data FROM spaces_nodes WHERE id=$1 AND space_id=$2 AND kind='video'",
    )
    .bind(&request.output_node_id)
    .bind(&request.space_id)
    .fetch_one(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    let data: Value = serde_json::from_str(&encoded).map_err(db::json_error)?;
    let path = pending_output::validate_unpublished_asset(&data)?.to_owned();
    let parent = Path::new(&path)
        .parent()
        .ok_or("Generated video output path is invalid")?
        .canonicalize()
        .map_err(|error| format!("Unable to resolve output directory: {error}"))?;
    let expected_dir = directory
        .canonicalize()
        .map_err(|error| format!("Unable to resolve asset directory: {error}"))?;
    if parent != expected_dir {
        return Err("Generated video output path is outside the Space asset directory".into());
    }
    Ok(path)
}

async fn persist_start(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    request: &GenerateVideoRequest,
    target: &TaskExecutionTarget,
) -> Result<(), String> {
    let now = crate::foundation::clock::unix_time_millis()?;
    sqlx::query("INSERT INTO spaces_knowledge_derivations(id,space_id,output_node_id,action_kind,action_version,engine,status,created_at,updated_at) VALUES($1,$2,$3,'generate-video',1,$4,'running',$5,$5)")
        .bind(&request.id).bind(&request.space_id).bind(&request.output_node_id)
        .bind(target.engine()).bind(now)
        .execute(&mut **tx).await.map_err(db::sql_error)?;
    inputs::insert(tx, &request.id, &source_inputs::records(&request.inputs)).await
}
