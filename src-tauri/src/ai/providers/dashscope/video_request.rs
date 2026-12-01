//! The request body an Alibaba video protocol accepts, and the picture field
//! each input mode travels in.
//!
//! The field names here are the vendor's, spelled exactly as the API reference
//! publishes them. Renaming one is a protocol change, which is what the tests
//! under `tests/` hold the spelling to.

use serde::Serialize;

use super::protocol::VideoProtocol;
use crate::ai::contracts::{MediaReference, VideoGenerationInput, VideoInputMode, VideoTaskInput};
use crate::foundation::app_error::{AppError, AppResult};

/// The reference function `wanx2.1-vace-plus` needs named beside its pictures.
const VACE_REFERENCE_FUNCTION: &str = "image_reference";

/// One submission: the AIGC path it posts to and the body it posts.
#[derive(Debug)]
pub(crate) struct VideoSubmission<'a> {
    pub path: &'static str,
    pub request: CreateWanRequest<'a>,
}

#[derive(Debug, Serialize)]
pub(crate) struct CreateWanRequest<'a> {
    pub model: &'a str,
    pub input: WanInput<'a>,
    pub parameters: WanParameters<'a>,
}

/// `input` across every protocol. Each picture field belongs to exactly one of
/// them, and a request fills only the fields its own protocol documents.
#[derive(Debug, Serialize)]
pub(crate) struct WanInput<'a> {
    pub prompt: &'a str,
    /// wan2.7 / wan3.0: every picture, labelled with the frame it is.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub media: Vec<WanMedia<'a>>,
    /// wan2.6 and earlier image-to-video: the single frame.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub img_url: Option<&'a str>,
    /// wan2.6-r2v: reference subjects, in the order the prompt names them.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub reference_urls: Vec<&'a str>,
    /// wanx2.1-vace-plus: which of its reference functions to run.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub function: Option<&'static str>,
    /// wanx2.1-vace-plus: the reference pictures.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub ref_images_url: Vec<&'a str>,
    /// wan2.2-kf2v / wanx2.1-kf2v: the pinned start of the clip.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub first_frame_url: Option<&'a str>,
    /// wan2.2-kf2v / wanx2.1-kf2v: the pinned end of the clip.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_frame_url: Option<&'a str>,
}

#[derive(Debug, Serialize)]
pub(crate) struct WanMedia<'a> {
    #[serde(rename = "type")]
    pub kind: &'static str,
    pub url: &'a str,
}

/// `parameters` across every protocol: a resolution tier where a picture
/// decides the frame, literal pixels where the caller does.
#[derive(Debug, Serialize)]
pub(crate) struct WanParameters<'a> {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resolution: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ratio: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<&'static str>,
    pub duration: u16,
    pub prompt_extend: bool,
}

impl<'a> WanInput<'a> {
    /// A prompt with no picture, which is all a text-to-video request carries.
    fn prompted(prompt: &'a str) -> Self {
        Self {
            prompt,
            media: Vec::new(),
            img_url: None,
            reference_urls: Vec::new(),
            function: None,
            ref_images_url: Vec::new(),
            first_frame_url: None,
            last_frame_url: None,
        }
    }
}

/// The picture fields one protocol fills, or the refusal for a mode that
/// protocol has no field for.
pub(super) fn wan_input<'a>(
    protocol: VideoProtocol,
    model: &str,
    req: &'a VideoGenerationInput,
) -> AppResult<WanInput<'a>> {
    let mut input = WanInput::prompted(req.prompt.as_str());
    match protocol {
        VideoProtocol::Unified { last_frame, .. } => {
            input.media = unified_media(last_frame, model, &req.task)?;
        }
        VideoProtocol::LegacyFirstFrame { .. } => {
            input.img_url = legacy_first_frame(model, &req.task)?;
        }
        VideoProtocol::LegacyTextToVideo { .. } => legacy_prompt_only(model, &req.task)?,
        VideoProtocol::LegacyReferences => {
            input.reference_urls = legacy_references(model, &req.task)?;
        }
        VideoProtocol::LegacyVace => {
            let references = legacy_references(model, &req.task)?;
            if references.is_empty() {
                // `input.function` only runs on something, so a prompt alone
                // has nothing this protocol can express.
                return Err(unexpressible(model, req.task.mode()));
            }
            input.function = Some(VACE_REFERENCE_FUNCTION);
            input.ref_images_url = references;
        }
        VideoProtocol::LegacyKeyframes => {
            (input.first_frame_url, input.last_frame_url) = legacy_keyframes(model, &req.task)?;
        }
    }
    Ok(input)
}

/// wan2.7 / wan3.0: one `input.media[]` entry per picture, typed with the frame
/// it is, so a first frame never travels as an element of an unlabelled list.
fn unified_media<'a>(
    pins_last_frame: bool,
    model: &str,
    task: &'a VideoTaskInput<MediaReference>,
) -> AppResult<Vec<WanMedia<'a>>> {
    match task {
        VideoTaskInput::TextToVideo => Ok(Vec::new()),
        VideoTaskInput::ImageToVideo { first_frame } => Ok(vec![media("first_frame", first_frame)]),
        VideoTaskInput::FirstLastFrame {
            first_frame,
            last_frame,
        } if pins_last_frame => Ok(vec![
            media("first_frame", first_frame),
            media("last_frame", last_frame),
        ]),
        VideoTaskInput::ReferenceImages { images } => Ok(images
            .iter()
            .map(|image| media("reference_image", image))
            .collect()),
        task => Err(unexpressible(model, task.mode())),
    }
}

/// wan2.6 and earlier image-to-video: `input.img_url` is the only picture
/// field, and the picture decides the aspect of the result.
fn legacy_first_frame<'a>(
    model: &str,
    task: &'a VideoTaskInput<MediaReference>,
) -> AppResult<Option<&'a str>> {
    match task {
        VideoTaskInput::TextToVideo => Ok(None),
        VideoTaskInput::ImageToVideo { first_frame } => Ok(Some(first_frame.as_location())),
        task => Err(unexpressible(model, task.mode())),
    }
}

/// A protocol with no picture field at all, so only a prompt is expressible.
fn legacy_prompt_only(model: &str, task: &VideoTaskInput<MediaReference>) -> AppResult<()> {
    match task {
        VideoTaskInput::TextToVideo => Ok(()),
        task => Err(unexpressible(model, task.mode())),
    }
}

/// wan2.6-r2v and wanx2.1-vace-plus: every reference the person attached, in
/// the order the prompt names them. None is trimmed to a first element.
/// wan2.6-r2v documents zero references as valid, so a prompt alone is listed
/// as an empty field rather than refused.
fn legacy_references<'a>(
    model: &str,
    task: &'a VideoTaskInput<MediaReference>,
) -> AppResult<Vec<&'a str>> {
    match task {
        VideoTaskInput::TextToVideo => Ok(Vec::new()),
        VideoTaskInput::ReferenceImages { images } => {
            Ok(images.iter().map(MediaReference::as_location).collect())
        }
        task => Err(unexpressible(model, task.mode())),
    }
}

/// wan2.2-kf2v-flash / wanx2.1-kf2v-plus: `input.first_frame_url`, with the
/// `input.last_frame_url` that makes them keyframe models and is optional.
fn legacy_keyframes<'a>(
    model: &str,
    task: &'a VideoTaskInput<MediaReference>,
) -> AppResult<(Option<&'a str>, Option<&'a str>)> {
    match task {
        VideoTaskInput::ImageToVideo { first_frame } => Ok((Some(first_frame.as_location()), None)),
        VideoTaskInput::FirstLastFrame {
            first_frame,
            last_frame,
        } => Ok((
            Some(first_frame.as_location()),
            Some(last_frame.as_location()),
        )),
        task => Err(unexpressible(model, task.mode())),
    }
}

fn media<'a>(kind: &'static str, reference: &'a MediaReference) -> WanMedia<'a> {
    WanMedia {
        kind,
        url: reference.as_location(),
    }
}

/// The refusal for a mode this model's documented protocol has no field for.
fn unexpressible(model: &str, mode: VideoInputMode) -> AppError {
    AppError::capability_not_supported(model, mode.label())
}
