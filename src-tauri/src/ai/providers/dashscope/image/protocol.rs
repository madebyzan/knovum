//! The Alibaba Model Studio image protocols, and the one place a model
//! identifier picks one.
//!
//! Four paths serve one catalogue: the synchronous multimodal read every current
//! picture model answers, the asynchronous generation task the models with a
//! documented edit task post an edit to, and the two legacy synthesis paths that
//! text-to-image and image-edit models below wan2.6 have instead. Which one an
//! identifier speaks decides its path, whether that path needs the
//! `X-DashScope-Async` header and which fields carry its prompt and pictures.
//! That decision is made here, from the identifier alone; an adapter reads a
//! finished request and never inspects a name of its own.
//!
//! QianwenAI mirrors these native paths and bodies verbatim behind a single
//! global root, so its image adapter reads this same table instead of keeping a
//! second copy that could drift.

use super::request::{self, ImageSubmission};
use crate::ai::contracts::{ImageGenerationInput, ImageInputMode};
use crate::foundation::app_error::{AppError, AppResult};

/// The synchronous read a prompt, and most of the catalogue's edits, takes.
const MULTIMODAL_GENERATION_PATH: &str = "services/aigc/multimodal-generation/generation";
/// The generation task the generations that publish one post an edit to.
const IMAGE_GENERATION_PATH: &str = "services/aigc/image-generation/generation";
/// The task path every text-to-image model below wan2.6 has instead.
const TEXT_TO_IMAGE_SYNTHESIS_PATH: &str = "services/aigc/text2image/image-synthesis";
/// The task path the two image editors below wan2.6 have instead.
const IMAGE_TO_IMAGE_SYNTHESIS_PATH: &str = "services/aigc/image2image/image-synthesis";

/// The image protocol one identifier speaks.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(in crate::ai::providers::dashscope) enum ImageProtocol {
    /// qwen-image, wan2.7-image, wan2.6 and z-image: `input.messages[]` carries
    /// the pictures and the prompt. `asynchronous` marks the generations that
    /// publish a generation task, which is where an edit of theirs goes.
    Messages { asynchronous: bool },
    /// wan2.5 and earlier text-to-image: `input.prompt`, on a task path.
    LegacyPrompt,
    /// wan2.5-i2i-preview: `input.images[]`, on a task path.
    LegacyImages,
    /// wanx2.1-imageedit: one `input.base_image_url`, on a task path.
    LegacyBaseImage,
}

impl ImageProtocol {
    /// The protocol one identifier speaks. This match is the only place a model
    /// name decides a path, a header and a body shape.
    pub(in crate::ai::providers::dashscope) fn of(model: &str) -> Self {
        match model {
            // wan2.7-image and wan2.6 answer a prompt synchronously and publish an
            // asynchronous generation task for an edit.
            name if name.starts_with("wan2.7-image") || name.starts_with("wan2.6-") => {
                Self::Messages { asynchronous: true }
            }
            // qwen-image-3.0 is the same split; the 2.1 and 2.0 series stay on the
            // synchronous read for both of their modes.
            name if name.starts_with("qwen-image-3") => Self::Messages { asynchronous: true },
            // The editors below wan2.6 are asynchronous-only image-to-image models.
            name if name.starts_with("wan2.5-i2i") => Self::LegacyImages,
            name if name.starts_with("wanx2.1-imageedit") => Self::LegacyBaseImage,
            // Text-to-image at wan2.5 and earlier has no synchronous HTTP call: the
            // only way to one is a task on the legacy synthesis path.
            name if name.contains("-t2i") => Self::LegacyPrompt,
            // qwen-image-2.x, z-image-turbo and an identifier the catalog does not
            // list are served by the synchronous read, which takes one picture.
            _ => Self::Messages {
                asynchronous: false,
            },
        }
    }

    /// A picture the words alone decide. Only the legacy path publishes a prompt
    /// as a task, and none of the editors documents a prompt-only call.
    fn prompt_only(self, model: &str, req: &ImageGenerationInput) -> AppResult<ImageSubmission> {
        let ratio = req.aspect_ratio.ok_or_else(missing_frame)?;
        // The legacy synthesis models publish a narrower side range than the
        // message models, so each reads the frame in its own units.
        let size = match self {
            Self::LegacyPrompt => request::legacy_image_size(ratio),
            _ => request::image_size(ratio),
        };
        let (path, async_header, body) = match self {
            Self::Messages { .. } => (
                MULTIMODAL_GENERATION_PATH,
                false,
                request::messages(model, &[], &req.prompt, Some(size)),
            ),
            Self::LegacyPrompt => (
                TEXT_TO_IMAGE_SYNTHESIS_PATH,
                true,
                request::legacy_prompt(model, &req.prompt, size),
            ),
            Self::LegacyImages | Self::LegacyBaseImage => {
                return Err(unexpressible(model, ImageInputMode::TextToImage))
            }
        };
        Ok(ImageSubmission {
            path,
            async_header,
            body,
        })
    }

    /// A picture the person attached. An edit keeps the frame of that picture, so
    /// none of these bodies asks for a size.
    fn edit(self, model: &str, req: &ImageGenerationInput) -> AppResult<ImageSubmission> {
        let references = req.references.as_slice();
        match self {
            Self::Messages { asynchronous } => Ok(ImageSubmission {
                path: if asynchronous {
                    IMAGE_GENERATION_PATH
                } else {
                    MULTIMODAL_GENERATION_PATH
                },
                async_header: asynchronous,
                body: request::messages(model, references, &req.prompt, None),
            }),
            Self::LegacyImages => Ok(ImageSubmission {
                path: IMAGE_TO_IMAGE_SYNTHESIS_PATH,
                async_header: true,
                body: request::legacy_images(model, references, &req.prompt),
            }),
            // wanx2.1-imageedit has one base-image field, so pictures beyond the
            // first are a request this protocol has nowhere to put.
            Self::LegacyBaseImage => match references.split_first() {
                Some((base_image, [])) => Ok(ImageSubmission {
                    path: IMAGE_TO_IMAGE_SYNTHESIS_PATH,
                    async_header: true,
                    body: request::legacy_base_image(model, base_image, &req.prompt),
                }),
                Some((_, _)) => Err(unexpressible(model, ImageInputMode::MultiReference)),
                None => Err(unexpressible(model, ImageInputMode::ImageToImage)),
            },
            Self::LegacyPrompt => Err(unexpressible(model, ImageInputMode::ImageToImage)),
        }
    }
}

/// The submission for one request: where it posts, whether that path opens a
/// task, and what it posts.
pub(crate) fn create_image_request(
    model: &str,
    req: &ImageGenerationInput,
) -> AppResult<ImageSubmission> {
    let protocol = ImageProtocol::of(model);
    // A reference is what separates a picture a model draws from one it changes.
    if req.references.is_empty() {
        return protocol.prompt_only(model, req);
    }
    protocol.edit(model, req)
}

/// Words alone decide a picture, so the words have to carry its frame.
fn missing_frame() -> AppError {
    AppError::new(
        crate::foundation::app_error::AppErrorCode::InvalidRequest,
        "A text-to-image request needs an aspect ratio",
    )
}

/// The refusal for a mode this model's documented protocol has no field for.
fn unexpressible(model: &str, mode: ImageInputMode) -> AppError {
    AppError::capability_not_supported(model, mode.label())
}
