use super::{
    directives::{
        collect_directives, parse_directive, EditorMediaKind, MediaGenerationDirective,
        MAX_GENERATED_MEDIA_PER_TURN,
    },
    EditorMediaCapabilities,
};
use crate::contracts::{ImageAspectRatio, VideoAspectRatio};

#[test]
fn parses_multimodal_image_and_video_directives_deduplicates_and_ignores_code() {
    let md = concat!(
        "![cover](knovum-gen://image?prompt=little%20fox%20with%20lantern&aspect=3:2)\n\n",
        "![dup](knovum-gen://image?prompt=little+fox+with+lantern&aspect=3:2)\n\n",
        "![scene2](knovum-gen://image?prompt=starry+sky&aspect=invalid)\n\n",
        "![scene3](knovum-gen://image?prompt=forest+stream&aspect=4:3)\n\n",
        "![scene4](knovum-gen://image?prompt=mountain+dawn&aspect=1:1)\n\n",
        "![clip](knovum-gen://video?prompt=lantern+floating+in+night+wind&aspect=16:9&duration=7)\n\n",
        "![clip-clamped](knovum-gen://video?prompt=starlight+ripple&duration=99)\n\n",
        "![portrait-clip](knovum-gen://video?prompt=harbour+lights&aspect=9:16&duration=4)\n\n",
        "![unknown](knovum-gen://audio?prompt=ignored)\n\n",
        "```md\n![code](knovum-gen://image?prompt=ignored)\n```\n",
    );
    let directives = collect_directives(md);
    assert_eq!(
        directives,
        vec![
            image("little fox with lantern", ImageAspectRatio::Landscape),
            // A value the frame vocabulary does not have keeps the default.
            image("starry sky", ImageAspectRatio::Widescreen),
            // 4:3 is now part of the canonical 8-ratio image vocabulary shared with Knovum Cloud.
            image("forest stream", ImageAspectRatio::Standard),
            image("mountain dawn", ImageAspectRatio::Square),
            video(
                "lantern floating in night wind",
                VideoAspectRatio::Widescreen,
                7
            ),
            video("starlight ripple", VideoAspectRatio::Widescreen, 10),
            video("harbour lights", VideoAspectRatio::Vertical, 4),
        ]
    );
    assert_eq!(directives[0].kind(), EditorMediaKind::Image);
    assert_eq!(directives[4].kind(), EditorMediaKind::Video);
}

#[test]
fn a_video_directive_keeps_only_the_frames_a_player_fills() {
    // 3:2 is an image frame, and a length below the offered span is raised to it.
    assert_eq!(
        parse_directive("knovum-gen://video?prompt=tide&aspect=3:2&duration=3"),
        Some(video("tide", VideoAspectRatio::Widescreen, 4))
    );
    assert_eq!(
        parse_directive("knovum-gen://video?prompt=tide&aspect=1:1&duration=long"),
        Some(video("tide", VideoAspectRatio::Square, 5))
    );
}

#[test]
fn a_directive_without_a_prompt_or_of_an_unknown_modality_is_not_one() {
    assert!(parse_directive("knovum-gen://image?aspect=1:1").is_none());
    assert!(parse_directive("knovum-gen://audio?prompt=ignored").is_none());
    assert!(parse_directive("knovum-gen://image").is_none());
    assert!(parse_directive("https://example.com/illustration.png").is_none());
}

#[test]
fn enforces_safety_ceiling_without_artificial_three_item_cap() {
    let md = (0..20)
        .map(|index| format!("![img-{index}](knovum-gen://image?prompt=scene+{index})"))
        .collect::<Vec<_>>()
        .join("\n\n");
    let directives = collect_directives(&md);
    assert_eq!(directives.len(), MAX_GENERATED_MEDIA_PER_TURN);
}

#[test]
fn prompt_guidance_advertises_only_enabled_modalities() {
    let none = EditorMediaCapabilities::default().prompt_guidance();
    assert!(!none.contains("knovum-gen://"));

    let image_only = EditorMediaCapabilities {
        image: true,
        video: false,
    }
    .prompt_guidance();
    assert!(image_only.contains("knovum-gen://image"));
    assert!(!image_only.contains("knovum-gen://video"));

    let both = EditorMediaCapabilities {
        image: true,
        video: true,
    }
    .prompt_guidance();
    assert!(both.contains("knovum-gen://image"));
    assert!(both.contains("knovum-gen://video"));
    for ratio in ImageAspectRatio::ALL {
        assert!(
            both.contains(ratio.as_str()),
            "{} is offered",
            ratio.as_str()
        );
    }
    for ratio in VideoAspectRatio::ALL {
        assert!(
            both.contains(ratio.as_str()),
            "{} is offered",
            ratio.as_str()
        );
    }
    assert!(!both.contains("5:4"));
    assert!(!both.contains("7:5"));
}

fn image(prompt: &str, aspect_ratio: ImageAspectRatio) -> MediaGenerationDirective {
    MediaGenerationDirective::Image {
        prompt: prompt.to_owned(),
        aspect_ratio,
    }
}

fn video(
    prompt: &str,
    aspect_ratio: VideoAspectRatio,
    duration_seconds: u16,
) -> MediaGenerationDirective {
    MediaGenerationDirective::Video {
        prompt: prompt.to_owned(),
        aspect_ratio,
        duration_seconds,
    }
}
