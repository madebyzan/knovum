use serde::{Deserialize, Serialize};

use crate::ai::contracts::VideoTaskInput;

#[derive(Serialize)]
pub struct CreateWanRequest<'a> {
    pub model: &'a str,
    pub input: WanInput<'a>,
    pub parameters: WanParameters<'a>,
}

#[derive(Serialize)]
pub struct WanInput<'a> {
    pub prompt: &'a str,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub media: Vec<WanMedia<'a>>,
}

#[derive(Serialize)]
pub struct WanMedia<'a> {
    #[serde(rename = "type")]
    pub kind: &'static str,
    pub url: &'a str,
}

#[derive(Serialize)]
pub struct WanParameters<'a> {
    pub resolution: &'static str,
    pub ratio: &'a str,
    pub duration: u8,
    pub prompt_extend: bool,
}

#[derive(Deserialize)]
pub struct WanResponse {
    pub output: Option<WanOutput>,
    pub code: Option<String>,
    pub message: Option<String>,
}

#[derive(Deserialize)]
pub struct WanOutput {
    pub task_id: String,
    pub task_status: String,
    pub video_url: Option<String>,
    pub code: Option<String>,
    pub message: Option<String>,
}

pub fn create_wan_request<'a>(
    model: &'a str,
    prompt: &'a str,
    ratio: &'a str,
    duration_seconds: u8,
    input: &'a VideoTaskInput,
) -> CreateWanRequest<'a> {
    let media = match input {
        VideoTaskInput::TextToVideo => Vec::new(),
        VideoTaskInput::ImageToVideo { image } => vec![WanMedia {
            kind: "first_frame",
            url: image,
        }],
        VideoTaskInput::FirstLastFrame {
            first_frame,
            last_frame,
        } => vec![
            WanMedia { kind: "first_frame", url: first_frame },
            WanMedia { kind: "last_frame", url: last_frame },
        ],
        VideoTaskInput::ReferenceImages { images } => images
            .iter()
            .map(|url| WanMedia { kind: "reference_image", url })
            .collect(),
    };
    CreateWanRequest {
        model,
        input: WanInput { prompt, media },
        parameters: WanParameters {
            resolution: "720P",
            ratio,
            duration: duration_seconds,
            prompt_extend: true,
        },
    }
}

pub fn create_kf2v_request(
    model: &str,
    prompt: &str,
    first_frame: &str,
    last_frame: &str,
    duration: u8,
) -> serde_json::Value {
    serde_json::json!({
        "model": model,
        "input": {
            "first_frame_url": first_frame,
            "last_frame_url": last_frame,
            "prompt": prompt,
        },
        "parameters": {
            "resolution": "720P",
            "duration": duration,
            "prompt_extend": true,
            "watermark": false,
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wan_request_preserves_first_last_and_reference_roles() {
        let frames = VideoTaskInput::FirstLastFrame {
            first_frame: "first.png".into(),
            last_frame: "last.png".into(),
        };
        let request = create_wan_request("wan2.2-kf2v", "move", "16:9", 5, &frames);
        assert_eq!(request.input.media[0].kind, "first_frame");
        assert_eq!(request.input.media[1].kind, "last_frame");

        let refs = VideoTaskInput::ReferenceImages {
            images: vec!["a.png".into(), "b.png".into()],
        };
        let request = create_wan_request("wan", "look", "16:9", 5, &refs);
        assert_eq!(request.input.media.len(), 2);
        assert!(request.input.media.iter().all(|media| media.kind == "reference_image"));
    }
}
