//! The two response shapes the Alibaba image paths answer with, and where each
//! of them puts the picture.
//!
//! The request side of this protocol belongs to `image_protocol` and
//! `image_request`, which both Alibaba adapters read.

use serde::Deserialize;

#[derive(Deserialize)]
pub struct Response {
    pub output: Option<Output>,
    pub code: Option<String>,
    pub message: Option<String>,
}

#[derive(Deserialize)]
pub struct Output {
    pub task_id: Option<String>,
    pub task_status: Option<String>,
    pub results: Option<Vec<GeneratedImageLocation>>,
    pub choices: Option<Vec<Choice>>,
    pub code: Option<String>,
    pub message: Option<String>,
}

/// A picture of the legacy `output.results[]` shape, which also carries the
/// prompt the model actually drew from.
#[derive(Deserialize)]
pub struct GeneratedImageLocation {
    pub url: String,
    pub actual_prompt: Option<String>,
}

#[derive(Deserialize)]
pub struct Choice {
    pub message: ChoiceMessage,
}

#[derive(Deserialize)]
pub struct ChoiceMessage {
    pub content: Vec<ChoiceContent>,
}

#[derive(Deserialize)]
pub struct ChoiceContent {
    pub image: Option<String>,
}

/// The picture this answer carries, and the prompt it was drawn from where the
/// path reports one.
pub fn image_location(output: &Output) -> Option<(&str, Option<String>)> {
    if let Some(generated_image) = output.results.as_ref().and_then(|results| results.first()) {
        return Some((
            generated_image.url.as_str(),
            generated_image.actual_prompt.clone(),
        ));
    }
    output
        .choices
        .as_ref()?
        .iter()
        .flat_map(|choice| &choice.message.content)
        .find_map(|content| content.image.as_deref().map(|url| (url, None)))
}
