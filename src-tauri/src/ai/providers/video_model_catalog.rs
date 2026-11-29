use crate::ai::contracts::{ProviderKind, VideoInputMode, VideoModelSpec};

const COMMON_RATIOS: &[&str] = &["16:9", "9:16", "1:1"];
const WIDE_RATIOS: &[&str] = &["16:9", "9:16"];
const WAN_T2V_RATIOS: &[&str] = &["16:9", "9:16", "1:1", "4:3", "3:4"];
const GROK_RATIOS: &[&str] = &[
    "1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9", "5:2",
];

fn spec(
    input_modes: &[VideoInputMode],
    max_reference_images: u8,
    durations: &[u8],
    aspect_ratios: &[&str],
) -> VideoModelSpec {
    VideoModelSpec::new(
        input_modes.to_vec(),
        max_reference_images,
        durations.to_vec(),
        aspect_ratios.iter().map(|value| (*value).to_owned()).collect(),
    )
}

/// Specifications are keyed by concrete model identifiers. Unknown models stay unavailable
/// until their exact API contract and constraints have been verified.
pub fn video(provider: ProviderKind, model: &str) -> Option<VideoModelSpec> {
    match provider {
        ProviderKind::DashScope => dashscope(model),
        ProviderKind::QianwenAi => qianwen_ai(model),
        ProviderKind::Doubao => doubao(model),
        ProviderKind::Grok => grok(model),
        ProviderKind::Kling => kling(model),
        ProviderKind::OpenRouter => openrouter(model),
        _ => None,
    }
}

fn dashscope(model: &str) -> Option<VideoModelSpec> {
    use VideoInputMode::{FirstLastFrame as Frames, ImageToVideo as Image, TextToVideo as Text};
    let text = [Text];
    let image = [Image];
    let image_first_last = [Image, Frames];
    let first_last = [Frames];
    let wan_2_7_durations = (2..=15).collect::<Vec<_>>();
    Some(match model {
        "wan2.7-t2v"
        | "wan2.7-t2v-2026-06-12"
        | "wan2.7-t2v-2026-04-25" => {
            spec(&text, 0, &wan_2_7_durations, WAN_T2V_RATIOS)
        }
        "wan2.7-i2v" | "wan2.7-i2v-2026-04-25" => {
            spec(&image_first_last, 2, &wan_2_7_durations, &[])
        }
        "wan2.6-t2v" | "wan2.6-t2v-flash" => spec(&text, 0, &[5, 10, 15], COMMON_RATIOS),
        "wan2.6-i2v" | "wan2.6-i2v-flash" => spec(&image, 1, &[5, 10, 15], COMMON_RATIOS),
        "wan2.5-t2v-preview" => spec(&text, 0, &[5, 10], COMMON_RATIOS),
        "wan2.5-i2v-preview" => spec(&image, 1, &[5, 10], COMMON_RATIOS),
        "wan2.2-t2v-plus" | "wan2.2-t2v-flash" => spec(&text, 0, &[5, 10], COMMON_RATIOS),
        "wan2.2-i2v-plus" | "wan2.2-i2v-flash" => spec(&image, 1, &[5, 10], COMMON_RATIOS),
        "wan2.2-kf2v-flash" => spec(&first_last, 2, &[5], &[]),
        "wan2.1-t2v-plus" => spec(&text, 0, &[5], COMMON_RATIOS),
        "wan2.1-i2v-plus" | "wan2.1-i2v-turbo" => spec(&image, 1, &[5], COMMON_RATIOS),
        "wan2.1-kf2v-plus" | "wanx2.1-kf2v-plus" => spec(&first_last, 2, &[5], &[]),
        _ => return None,
    })
}

fn qianwen_ai(_model: &str) -> Option<VideoModelSpec> {
    // Qianwen AI uses a distinct API endpoint from Alibaba Cloud Model Studio.
    // Do not inherit DashScope model contracts without endpoint-specific documentation.
    None
}

fn doubao(model: &str) -> Option<VideoModelSpec> {
    use VideoInputMode::{
        FirstLastFrame as Frames, ImageToVideo as Image, ReferenceImages as References,
        TextToVideo as Text,
    };
    let modes = [Text, Image, Frames, References];
    Some(match model {
        "doubao-seedance-2-5-260628" => {
            spec(&modes, 30, &(4..=30).collect::<Vec<_>>(), COMMON_RATIOS)
        }
        "doubao-seedance-2-5-flash-261115" => {
            spec(&modes, 10, &(4..=30).collect::<Vec<_>>(), COMMON_RATIOS)
        }
        "doubao-seedance-2-0-260128"
        | "doubao-seedance-2-0-mini-260615"
        | "doubao-seedance-2-0-fast-260128" => {
            spec(&modes, 9, &(4..=15).collect::<Vec<_>>(), COMMON_RATIOS)
        }
        _ => return None,
    })
}

fn grok(model: &str) -> Option<VideoModelSpec> {
    use VideoInputMode::{
        FirstLastFrame as Frames, ImageToVideo as Image, ReferenceImages as References,
        TextToVideo as Text,
    };
    Some(match model {
        "grok-imagine-video-1.5" => spec(
            &[Text, Image, Frames, References],
            14,
            &(1..=15).collect::<Vec<_>>(),
            GROK_RATIOS,
        ),
        "grok-imagine-video-1.5-lite" => {
            spec(&[Text, Image], 1, &(1..=15).collect::<Vec<_>>(), GROK_RATIOS)
        }
        "grok-imagine-video" => {
            spec(&[Text, Image, References], 7, &(1..=10).collect::<Vec<_>>(), GROK_RATIOS)
        }
        _ => return None,
    })
}

fn kling(model: &str) -> Option<VideoModelSpec> {
    use VideoInputMode::{FirstLastFrame as Frames, ImageToVideo as Image, TextToVideo as Text};
    Some(match model {
        "kling-v2-5-turbo-pro" => spec(&[Text, Image, Frames], 2, &[5, 10], COMMON_RATIOS),
        _ => return None,
    })
}

fn openrouter(model: &str) -> Option<VideoModelSpec> {
    use VideoInputMode::{FirstLastFrame as Frames, ImageToVideo as Image, TextToVideo as Text};
    Some(match model {
        "google/veo-3.1" | "google/veo-3.1-fast" => {
            spec(&[Text, Image, Frames], 2, &[4, 6, 8], WIDE_RATIOS)
        }
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unknown_model_ids_never_inherit_a_family_capability() {
        for provider in [
            ProviderKind::DashScope,
            ProviderKind::QianwenAi,
            ProviderKind::Doubao,
            ProviderKind::Grok,
            ProviderKind::Kling,
            ProviderKind::OpenRouter,
        ] {
            assert!(video(provider, "made-up-video-model").is_none());
        }
    }

    #[test]
    fn wan_first_last_frame_has_a_distinct_exact_specification() {
        let model = video(ProviderKind::DashScope, "wan2.2-kf2v-flash").unwrap();
        assert_eq!(model.input_modes, [VideoInputMode::FirstLastFrame]);
        assert_eq!(model.supported_durations_seconds, [5]);
        assert!(video(ProviderKind::QianwenAi, "wan2.2-kf2v-flash").is_none());
    }

    #[test]
    fn provider_reference_image_limits_are_not_interchangeable() {
        assert_eq!(
            video(ProviderKind::Doubao, "doubao-seedance-2-5-260628")
                .unwrap()
                .max_reference_images,
            30
        );
        assert_eq!(
            video(ProviderKind::Grok, "grok-imagine-video-1.5")
                .unwrap()
                .max_reference_images,
            14
        );
    }
}
