use std::collections::BTreeSet;

use crate::spaces::actions::{
    self,
    discovery::{
        is_agent_capable, is_on_demand, is_surface_visible, require_on_demand_action, AgentSurface,
        ConfiguredMedia, ExternalMcpAccessLevel, ExternalMcpPolicy,
    },
    SpaceActionCategory, SpaceActionImpact,
};
use knovum_ai::contracts::RoutingPurpose;

fn external_policy(
    access_level: ExternalMcpAccessLevel,
    allowed_space_ids: Option<BTreeSet<String>>,
) -> ExternalMcpPolicy {
    ExternalMcpPolicy {
        client_id: "client-1".into(),
        client_name: "Test Client".into(),
        access_level,
        allowed_space_ids,
    }
}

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
    let desktop_multi = AgentSurface::DesktopMcp { multi_space: true };

    for action in actions::definitions() {
        let is_media = action.category == SpaceActionCategory::Generation
            && (action.impact == SpaceActionImpact::ReadOnly
                || matches!(
                    action.routing_purpose,
                    Some(RoutingPurpose::ImageGeneration | RoutingPurpose::VideoGeneration)
                ));
        if actions::is_agent_inference(action) {
            for media in [none, image_only, video_only, both] {
                assert!(
                    require_on_demand_action(action.id, desktop_multi, media)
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
                    require_on_demand_action(action.id, desktop_multi, media)
                        .err()
                        .unwrap()
                        .starts_with("canvas-only-action:"),
                    "canvas-only action {}",
                    action.id
                );
            }
        } else if is_media {
            assert!(
                require_on_demand_action(action.id, desktop_multi, none)
                    .err()
                    .unwrap()
                    .starts_with("media-model-not-configured:"),
                "media action {} should require a configured model",
                action.id
            );
            assert!(
                require_on_demand_action(action.id, desktop_multi, both).is_ok(),
                "media action {} should be available when configured",
                action.id
            );
        } else {
            assert!(
                is_surface_visible(action, desktop_multi, none),
                "agent-capable action {} should be visible",
                action.id
            );
        }
    }

    assert!(require_on_demand_action("generate-image", desktop_multi, image_only).is_ok());
    assert!(require_on_demand_action("list-ai-models", desktop_multi, image_only).is_ok());
    assert!(require_on_demand_action("generate-video", desktop_multi, image_only).is_err());

    assert!(require_on_demand_action("generate-video", desktop_multi, video_only).is_ok());
    assert!(require_on_demand_action("list-ai-models", desktop_multi, video_only).is_ok());
    assert!(require_on_demand_action("generate-image", desktop_multi, video_only).is_err());

    // Strict Tier 1 / Tier 2 mutual exclusion (One Canonical Way).
    let desktop_single = AgentSurface::DesktopMcp { multi_space: false };
    for direct in [
        "list-nodes",
        "search-nodes",
        "read-node",
        "read-node-chunks",
        "get-structure",
    ] {
        let def = actions::require(direct).unwrap();
        assert!(!is_on_demand(def, AgentSurface::Builtin, both));
        assert!(!is_on_demand(def, desktop_single, both));
        assert!(require_on_demand_action(direct, desktop_single, both)
            .err()
            .unwrap()
            .starts_with("use-direct-tool:"));
    }
    let create_node = actions::require("create-node").unwrap();
    assert!(!is_on_demand(create_node, AgentSurface::Builtin, both));
    assert!(is_on_demand(create_node, desktop_single, both));
    assert!(
        require_on_demand_action("create-node", AgentSurface::Builtin, both)
            .err()
            .unwrap()
            .starts_with("use-direct-tool:")
    );
    assert!(require_on_demand_action("create-node", desktop_single, both).is_ok());
}

#[test]
fn external_mcp_surface_projects_declaratively_from_action_metadata_and_policy() {
    let both = ConfiguredMedia {
        image: true,
        video: true,
    };
    let read_only = external_policy(ExternalMcpAccessLevel::ReadOnly, None);
    let capture = external_policy(ExternalMcpAccessLevel::Capture, None);
    let read_write = external_policy(ExternalMcpAccessLevel::ReadWrite, None);
    let single_space_rw = external_policy(
        ExternalMcpAccessLevel::ReadWrite,
        Some(BTreeSet::from(["space-a".into()])),
    );

    // ReadOnly: knowledge queries visible, all mutations/capture/generation blocked.
    assert!(require_on_demand_action(
        "list-relations",
        AgentSurface::ExternalMcp(&read_only),
        both
    )
    .is_ok());
    assert!(require_on_demand_action(
        "list-knowledge-health",
        AgentSurface::ExternalMcp(&read_only),
        both
    )
    .is_ok());
    for blocked in [
        "create-node",
        "capture-webpage",
        "import-resource",
        "update-node",
        "create-section",
        "delete-nodes",
        "generate-image",
    ] {
        assert!(
            require_on_demand_action(blocked, AgentSurface::ExternalMcp(&read_only), both)
                .err()
                .unwrap()
                .starts_with("permission-denied:"),
            "ReadOnly must block {blocked}"
        );
    }

    // Capture: immediate Content creation (create-node, capture-webpage) allowed; mutations/structure/durable blocked.
    assert!(
        require_on_demand_action("create-node", AgentSurface::ExternalMcp(&capture), both).is_ok()
    );
    assert!(
        require_on_demand_action("capture-webpage", AgentSurface::ExternalMcp(&capture), both)
            .is_ok()
    );
    assert!(
        require_on_demand_action("import-resource", AgentSurface::ExternalMcp(&capture), both)
            .is_ok()
    );
    for blocked in [
        "update-node",
        "delete-nodes",
        "create-section",
        "render-document",
        "import-media",
        "commit-knowledge-changes",
    ] {
        assert!(
            require_on_demand_action(blocked, AgentSurface::ExternalMcp(&capture), both)
                .err()
                .unwrap()
                .starts_with("permission-denied:"),
            "Capture must block {blocked}"
        );
    }

    // ReadWrite: full Space CRUD (including undoable soft-delete), structure, cross-space move, knowledge, and durable actions allowed.
    for allowed in [
        "create-node",
        "update-node",
        "delete-nodes",
        "capture-webpage",
        "import-resource",
        "move-nodes-to-space",
        "create-section",
        "move-nodes-to-section",
        "arrange-nodes",
        "review-provenance",
        "commit-knowledge-changes",
        "render-document",
        "import-media",
        "generate-image",
        "generate-video",
    ] {
        assert!(
            require_on_demand_action(allowed, AgentSurface::ExternalMcp(&read_write), both).is_ok(),
            "ReadWrite should allow {allowed}"
        );
    }

    // Single-space policy automatically hides CrossSpace actions like move-nodes-to-space.
    assert!(require_on_demand_action(
        "move-nodes-to-space",
        AgentSurface::ExternalMcp(&single_space_rw),
        both
    )
    .err()
    .unwrap()
    .starts_with("permission-denied:"));
}
