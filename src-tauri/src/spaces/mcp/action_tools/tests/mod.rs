use crate::ai::contracts::RoutingPurpose;
use crate::spaces::actions::{
    self,
    discovery::{
        is_agent_capable, is_on_demand, require_agent_action, require_on_demand_action,
        AgentSurface, ConfiguredMedia,
    },
};

#[test]
fn agent_visibility_isolates_canvas_only_and_inference_actions_and_gates_media_by_modality() {
    let none = ConfiguredMedia::default();
    let image_only = ConfiguredMedia {
        image: true,
        video: false,
    };
    let video_only = ConfiguredMedia {
        image: false,
        video: true,
    };
    let both = ConfiguredMedia {
        image: true,
        video: true,
    };

    for action in actions::definitions() {
        let without_media = require_agent_action(action.id, none);
        let is_media = action.id == "list-ai-models"
            || matches!(
                action.routing_purpose,
                Some(RoutingPurpose::ImageGeneration | RoutingPurpose::VideoGeneration)
            );
        if actions::is_agent_inference(action) {
            for media in [none, image_only, video_only, both] {
                assert!(
                    require_agent_action(action.id, media)
                        .err()
                        .unwrap()
                        .starts_with("agent-inference-reentry:"),
                    "inference action {}",
                    action.id
                );
            }
        } else if !is_agent_capable(action) {
            for media in [none, image_only, video_only, both] {
                assert!(
                    require_agent_action(action.id, media)
                        .err()
                        .unwrap()
                        .starts_with("canvas-only-action:"),
                    "canvas-only action {}",
                    action.id
                );
            }
        } else if is_media {
            assert!(
                without_media
                    .err()
                    .unwrap()
                    .starts_with("media-model-not-configured:"),
                "media action {} should require a configured model",
                action.id
            );
            assert!(
                require_agent_action(action.id, both).is_ok(),
                "media action {} should be available when configured",
                action.id
            );
        } else {
            assert!(without_media.is_ok(), "agent-capable action {}", action.id);
        }
    }

    assert!(require_agent_action("generate-image", image_only).is_ok());
    assert!(require_agent_action("list-ai-models", image_only).is_ok());
    assert!(require_agent_action("generate-video", image_only).is_err());

    assert!(require_agent_action("generate-video", video_only).is_ok());
    assert!(require_agent_action("list-ai-models", video_only).is_ok());
    assert!(require_agent_action("generate-image", video_only).is_err());

    for canvas_only in [
        "upscale-image",
        "generate-image-angle",
        "remove-image-object",
        "remove-image-background",
        "extract-image-selection",
        "generate-image-depth",
        "split-image-layers",
        "slice-sticker-sheet",
        "add-video-subtitles",
    ] {
        assert!(
            require_agent_action(canvas_only, both)
                .err()
                .unwrap()
                .starts_with("canvas-only-action:"),
            "{canvas_only} must stay canvas-only"
        );
    }

    // Strict Tier 1 / Tier 2 mutual exclusion (One Canonical Way).
    for direct in [
        "list-space-resources",
        "search-knowledge",
        "read-node",
        "read-node-chunks",
    ] {
        let def = actions::require(direct).unwrap();
        assert!(!is_on_demand(def, AgentSurface::Builtin, both));
        assert!(!is_on_demand(def, AgentSurface::DesktopMcp, both));
        assert!(
            require_on_demand_action(direct, AgentSurface::DesktopMcp, both)
                .err()
                .unwrap()
                .starts_with("use-direct-tool:")
        );
    }
    let create_node = actions::require("create-node").unwrap();
    assert!(!is_on_demand(create_node, AgentSurface::Builtin, both));
    assert!(is_on_demand(create_node, AgentSurface::DesktopMcp, both));
    assert!(
        require_on_demand_action("create-node", AgentSurface::Builtin, both)
            .err()
            .unwrap()
            .starts_with("use-direct-tool:")
    );
    assert!(require_on_demand_action("create-node", AgentSurface::DesktopMcp, both).is_ok());
}
