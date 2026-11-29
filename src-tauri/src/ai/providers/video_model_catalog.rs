use crate::ai::contracts::{
    ProviderKind, VideoInputMode, VideoInputModeSpec, VideoModelSpec,
};

const COMMON_RATIOS: &[&str] = &["16:9", "9:16", "1:1"];
const WAN_RATIOS: &[&str] = &["16:9", "9:16", "1:1", "4:3", "3:4"];
const WAN_3_RATIOS: &[&str] = &["21:9", "16:9", "4:3", "1:1", "3:4", "9:16"];
const WIDE_RATIOS: &[&str] = &["16:9", "9:16"];
const GROK_RATIOS: &[&str] = &[
    "1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9", "5:2",
];

fn operation(
    mode: VideoInputMode,
    max_reference_images: u8,
    durations: &[u8],
    aspect_ratios: &[&str],
) -> VideoInputModeSpec {
    VideoInputModeSpec::new(
        mode,
        max_reference_images,
        durations.to_vec(),
        aspect_ratios.iter().map(|value| (*value).to_owned()).collect(),
    )
}

fn spec(operations: Vec<VideoInputModeSpec>) -> VideoModelSpec {
    VideoModelSpec::new(operations)
}

/// Specifications are keyed by concrete model identifiers and then by the exact input
/// operation. A provider/model pair is available only where its adapter implements that
/// operation and the published limits are known.
pub fn video(provider: ProviderKind, model: &str) -> Option<VideoModelSpec> {
    match provider {
        ProviderKind::DashScope => dashscope(model),
        ProviderKind::QianwenAi => qianwen_ai(model),
        ProviderKind::Doubao => doubao(model),
        ProviderKind::Grok => grok(model),
        ProviderKind::Kling => kling(model),
        ProviderKind::OpenRouter => openrouter(model),
        ProviderKind::Hunyuan => hunyuan(model),
        _ => None,
    }
}

fn dashscope(model: &str) -> Option<VideoModelSpec> {
    use VideoInputMode::{FirstLastFrame as Frames, ImageToVideo as Image, ReferenceImages as Refs, TextToVideo as Text};

    let wan_2_7_duration = (2..=15).collect::<Vec<_>>();
    let wan_2_7_text = || {
        spec(vec![operation(
            Text,
            0,
            &wan_2_7_duration,
            WAN_RATIOS,
        )])
    };
    let wan_2_7_image = || {
        spec(vec![
            operation(Image, 1, &wan_2_7_duration, &[]),
            operation(Frames, 2, &wan_2_7_duration, &[]),
        ])
    };
    let wan_2_7_reference = || {
        spec(vec![operation(
            Refs,
            5,
            &wan_2_7_duration,
            WAN_RATIOS,
        )])
    };

    Some(match model {
        "wan2.7-t2v"
        | "wan2.7-t2v-2026-06-12"
        | "wan2.7-t2v-2026-04-25" => wan_2_7_text(),
        "wan2.7-i2v" | "wan2.7-i2v-2026-04-25" => wan_2_7_image(),
        "wan2.7-r2v" | "wan2.7-r2v-2026-06-12" => wan_2_7_reference(),
        "wan2.6-t2v" | "wan2.6-t2v-flash" => spec(vec![operation(
            Text,
            0,
            &[5, 10, 15],
            COMMON_RATIOS,
        )]),
        "wan2.6-i2v" | "wan2.6-i2v-flash" => spec(vec![operation(
            Image,
            1,
            &[5, 10, 15],
            &[],
        )]),
        "wan2.5-t2v-preview" => spec(vec![operation(
            Text,
            0,
            &[5, 10],
            COMMON_RATIOS,
        )]),
        "wan2.5-i2v-preview" => spec(vec![operation(
            Image,
            1,
            &[5, 10],
            &[],
        )]),
        "wan2.2-t2v-plus" | "wan2.2-t2v-flash" => spec(vec![operation(
            Text,
            0,
            &[5, 10],
            COMMON_RATIOS,
        )]),
        "wan2.2-i2v-plus" | "wan2.2-i2v-flash" => spec(vec![operation(
            Image,
            1,
            &[5, 10],
            &[],
        )]),
        "wan2.2-kf2v-flash" => spec(vec![operation(
            Frames,
            2,
            &[5],
            &[],
        )]),
        "wan2.1-t2v-plus" => spec(vec![operation(
            Text,
            0,
            &[5],
            COMMON_RATIOS,
        )]),
        "wan2.1-i2v-plus" | "wan2.1-i2v-turbo" => spec(vec![operation(
            Image,
            1,
            &[5],
            &[],
        )]),
        "wan2.1-kf2v-plus" | "wanx2.1-kf2v-plus" => spec(vec![operation(
            Frames,
            2,
            &[5],
            &[],
        )]),
        _ => return None,
    })
}

fn wan_3_0() -> VideoModelSpec {
    use VideoInputMode::{FirstLastFrame as Frames, ImageToVideo as Image, ReferenceImages as Refs, TextToVideo as Text};

    let durations = (2..=30).collect::<Vec<_>>();
    spec(vec![
        operation(Text, 0, &durations, WAN_3_RATIOS),
        operation(Image, 1, &durations, &[]),
        operation(Frames, 2, &durations, &[]),
        operation(Refs, 10, &durations, WAN_3_RATIOS),
    ])
}

fn qianwen_ai(model: &str) -> Option<VideoModelSpec> {
    if matches!(model, "wan3.0-video" | "wan3.0-video-prime") {
        return Some(wan_3_0());
    }
    match model {
        "wan2.7-t2v"
        | "wan2.7-t2v-2026-06-12"
        | "wan2.7-t2v-2026-04-25"
        | "wan2.7-i2v"
        | "wan2.7-i2v-2026-04-25"
        | "wan2.7-r2v"
        | "wan2.7-r2v-2026-06-12"
        | "wan2.6-t2v"
        | "wan2.6-t2v-flash"
        | "wan2.6-i2v"
        | "wan2.6-i2v-flash"
        | "wan2.5-t2v-preview"
        | "wan2.5-i2v-preview"
        | "wan2.2-t2v-plus"
        | "wan2.2-i2v-plus"
        | "wan2.2-i2v-flash"
        | "wan2.1-t2v-plus"
        | "wan2.1-i2v-plus"
        | "wan2.1-i2v-turbo" => dashscope(model),
        _ => None,
    }
}

fn doubao(model: &str) -> Option<VideoModelSpec> {
    use VideoInputMode::{FirstLastFrame as Frames, ImageToVideo as Image, ReferenceImages as Refs, TextToVideo as Text};

    let seedance_2_5_durations = (4..=30).collect::<Vec<_>>();
    let seedance_2_0_durations = (2..=15).collect::<Vec<_>>();

    let seedance_2_5 = |max_references: u8| {
        spec(vec![
            operation(Text, 0, &seedance_2_5_durations, COMMON_RATIOS),
            operation(Image, 1, &seedance_2_5_durations, &[]),
            operation(Frames, 2, &seedance_2_5_durations, &[]),
            operation(Refs, max_references, &seedance_2_5_durations, COMMON_RATIOS),
        ])
    };
    let seedance_2_0 = || {
        spec(vec![
            operation(Text, 0, &seedance_2_0_durations, COMMON_RATIOS),
            operation(Image, 1, &seedance_2_0_durations, &[]),
            operation(Frames, 2, &seedance_2_0_durations, &[]),
            operation(Refs, 9, &seedance_2_0_durations, COMMON_RATIOS),
        ])
    };

    match model {
        "doubao-seedance-2-5-260628" => Some(seedance_2_5(30)),
        "doubao-seedance-2-5-flash-261115" => Some(seedance_2_5(10)),
        "doubao-seedance-2-0-260128"
        | "doubao-seedance-2-0-mini-260615"
        | "doubao-seedance-2-0-fast-260128" => Some(seedance_2_0()),
        _ => None,
    }
}

fn grok(model: &str) -> Option<VideoModelSpec> {
    use VideoInputMode::{FirstLastFrame as Frames, ImageToVideo as Image, ReferenceImages as Refs, TextToVideo as Text};

    let durations = (1..=15).collect::<Vec<_>>();
    match model {
        "grok-imagine-video-1.5" => Some(spec(vec![
            operation(Text, 0, &durations, GROK_RATIOS),
            operation(Image, 1, &durations, &[]),
            operation(Frames, 2, &durations, &[]),
            operation(Refs, 14, &durations, GROK_RATIOS),
        ])),
        "grok-imagine-video-1.5-lite" => Some(spec(vec![
            operation(Text, 0, &durations, GROK_RATIOS),
            operation(Image, 1, &durations, &[]),
        ])),
        // grok-imagine-video is reserved for video edit/extension endpoints.
        // Those operations are not VideoTaskInput modes and are not advertised here.
        _ => None,
    }
}

fn kling(model: &str) -> Option<VideoModelSpec> {
    use VideoInputMode::{FirstLastFrame as Frames, ImageToVideo as Image, TextToVideo as Text};

    match model {
        "kling-v2-5-turbo-pro" => Some(spec(vec![
            operation(Text, 0, &[5, 10], COMMON_RATIOS),
            operation(Image, 1, &[5, 10], &[]),
            operation(Frames, 2, &[5, 10], &[]),
        ])),
        _ => None,
    }
}

fn hunyuan(model: &str) -> Option<VideoModelSpec> {
    use VideoInputMode::{ImageToVideo as Image, TextToVideo as Text};

    match model {
        "hy-video-v1.5" => Some(spec(vec![
            operation(Text, 0, &[5], &["16:9", "9:16", "1:1", "4:3", "3:4"]),
            operation(Image, 1, &[5], &[]),
        ])),
        _ => None,
    }
}

fn openrouter(model: &str) -> Option<VideoModelSpec> {
    use VideoInputMode::{FirstLastFrame as Frames, ImageToVideo as Image, TextToVideo as Text};

    match model {
        "google/veo-3.1" | "google/veo-3.1-fast" => Some(spec(vec![
            operation(Text, 0, &[4, 6, 8], WIDE_RATIOS),
            operation(Image, 1, &[4, 6, 8], &[]),
            operation(Frames, 2, &[4, 6, 8], &[]),
        ])),
        _ => None,
    }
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
    fn wan_2_7_models_have_distinct_text_image_and_reference_operations() {
        let text = video(ProviderKind::DashScope, "wan2.7-t2v").unwrap();
        let text_operation = text.operation(VideoInputMode::TextToVideo).unwrap();
        assert_eq!(text_operation.supported_durations_seconds, (2..=15).collect::<Vec<_>>());
        assert_eq!(text_operation.aspect_ratios.len(), 5);
        assert!(text.operation(VideoInputMode::ImageToVideo).is_none());

        let image = video(ProviderKind::DashScope, "wan2.7-i2v-2026-04-25").unwrap();
        assert_eq!(
            image.operation(VideoInputMode::ImageToVideo).unwrap().max_reference_images,
            1
        );
        assert_eq!(
            image.operation(VideoInputMode::FirstLastFrame).unwrap().max_reference_images,
            2
        );
        assert!(image.operation(VideoInputMode::TextToVideo).is_none());

        let references = video(ProviderKind::DashScope, "wan2.7-r2v").unwrap();
        assert_eq!(
            references.operation(VideoInputMode::ReferenceImages).unwrap().max_reference_images,
            5
        );
        assert!(references.operation(VideoInputMode::TextToVideo).is_none());
    }

    #[test]
    fn hunyuan_hy_video_v1_5_matches_the_tokenhub_contract() {
        let model = video(ProviderKind::Hunyuan, "hy-video-v1.5").unwrap();
        let text = model.operation(VideoInputMode::TextToVideo).unwrap();
        assert_eq!(text.supported_durations_seconds, [5]);
        assert_eq!(
            text.aspect_ratios,
            ["16:9", "9:16", "1:1", "4:3", "3:4"]
        );
        let image = model.operation(VideoInputMode::ImageToVideo).unwrap();
        assert_eq!(image.max_reference_images, 1);
        assert!(image.aspect_ratios.is_empty());
        assert!(model.operation(VideoInputMode::FirstLastFrame).is_none());
        assert!(video(ProviderKind::Hunyuan, "hy-video-v1.4").is_none());
    }

    #[test]
    fn qianwen_wan_3_0_operations_follow_the_platform_contract() {
        for model_id in ["wan3.0-video", "wan3.0-video-prime"] {
            let model = video(ProviderKind::QianwenAi, model_id).unwrap();
            assert_eq!(
                model.operation(VideoInputMode::ReferenceImages).unwrap().max_reference_images,
                10
            );
            assert_eq!(
                model.operation(VideoInputMode::ReferenceImages).unwrap().supported_durations_seconds,
                (2..=30).collect::<Vec<_>>()
            );
            assert!(model.operation(VideoInputMode::TextToVideo).is_some());
            assert!(model.operation(VideoInputMode::ImageToVideo).is_some());
            assert!(model.operation(VideoInputMode::FirstLastFrame).is_some());
        }
        // DashScope requires a workspace-scoped Wan3.0 endpoint, which its built-in
        // connection presets do not represent.
        assert!(video(ProviderKind::DashScope, "wan3.0-video").is_none());
    }

    #[test]
    fn seedance_limits_are_specific_to_the_selected_operation() {
        let model = video(ProviderKind::Doubao, "doubao-seedance-2-5-260628").unwrap();
        assert_eq!(
            model.operation(VideoInputMode::ReferenceImages).unwrap().max_reference_images,
            30
        );
        assert_eq!(
            model.operation(VideoInputMode::FirstLastFrame).unwrap().max_reference_images,
            2
        );
        assert_eq!(
            model.operation(VideoInputMode::TextToVideo).unwrap().max_reference_images,
            0
        );
        assert_eq!(
            model.operation(VideoInputMode::TextToVideo).unwrap().supported_durations_seconds,
            (4..=30).collect::<Vec<_>>()
        );
    }

    #[test]
    fn xai_editing_model_is_not_misrepresented_as_generation() {
        assert!(video(ProviderKind::Grok, "grok-imagine-video").is_none());
        let model = video(ProviderKind::Grok, "grok-imagine-video-1.5").unwrap();
        assert_eq!(
            model.operation(VideoInputMode::ReferenceImages).unwrap().max_reference_images,
            14
        );
        assert!(model.operation(VideoInputMode::FirstLastFrame).is_some());
        assert!(video(ProviderKind::Grok, "grok-imagine-video-1.5-lite")
            .unwrap()
            .operation(VideoInputMode::ReferenceImages)
            .is_none());
    }

    #[test]
    fn unknown_qianwen_model_ids_do_not_inherit_dashscope_specs() {
        assert!(video(ProviderKind::QianwenAi, "wan2.7-r2v").is_some());
        assert!(video(ProviderKind::QianwenAi, "unverified-wan-model").is_none());
    }
}
