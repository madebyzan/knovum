mod definition;
pub(crate) mod parameters;

use knovum_ai::contracts::{ExecutionCapability, RoutingPurpose};

use super::{
    SpaceActionCategory as Cat, SpaceActionCollectionInput, SpaceActionDefinition,
    SpaceActionInputRole as Input, SpaceActionOutputContract as Out, SpaceActionTier as Tier,
};
use definition::{
    canvas_image_action as canvas_image, cross_space, durable_action as durable,
    immediate_create_action as create, immediate_delete_action as delete,
    immediate_mutation_action as mutate, query_action as query,
};
use parameters::{
    ai_models, arrange_nodes, capture_webpage, create_group, create_node, create_section,
    delete_nodes, dissolve_group, dissolve_section, empty, image, image_layers, image_transform,
    import_media, import_resource, knowledge_changes, knowledge_events, knowledge_health,
    list_nodes, move_nodes_to_section, move_nodes_to_space, node, node_chunks, provenance, purpose,
    relation_path, relations, render_document, review_provenance, search_nodes, subtitles,
    translate_document, update_group, update_node, update_section, video,
};

pub(super) const ACTIONS: &[SpaceActionDefinition] = &[
    // Canvas-only interactive image editing
    canvas_image("upscale-image", image_transform),
    canvas_image("generate-image-angle", image_transform),
    canvas_image("remove-image-object", image_transform),
    canvas_image("remove-image-background", image_transform),
    canvas_image("extract-image-selection", image_transform),
    canvas_image("generate-image-depth", image_transform),
    canvas_image("split-image-layers", image_layers),
    canvas_image("slice-sticker-sheet", empty),
    // Tier 1 core reading
    query(
        "list-nodes",
        Cat::Reading,
        Tier::Core,
        list_nodes,
        Out::SpaceNodes,
    ),
    query(
        "search-nodes",
        Cat::Reading,
        Tier::Core,
        search_nodes,
        Out::SearchResults,
    ),
    query(
        "read-node",
        Cat::Reading,
        Tier::Core,
        node,
        Out::KnowledgeNode,
    ),
    query(
        "read-node-chunks",
        Cat::Reading,
        Tier::Core,
        node_chunks,
        Out::NodeChunks,
    ),
    query(
        "get-structure",
        Cat::Reading,
        Tier::Core,
        empty,
        Out::SpaceStructure,
    ),
    // Content CRUD & capture
    create(
        "create-node",
        Cat::Content,
        Tier::BuiltinCore,
        create_node,
        Out::ResourceReceipt,
    ),
    mutate(
        "update-node",
        Cat::Content,
        update_node,
        Out::ResourceReceipt,
    ),
    delete(
        "delete-nodes",
        Cat::Content,
        delete_nodes,
        Out::ResourceReceipt,
    ),
    cross_space(mutate(
        "move-nodes-to-space",
        Cat::Content,
        move_nodes_to_space,
        Out::SpaceTransferReceipt,
    )),
    create(
        "capture-webpage",
        Cat::Content,
        Tier::OnDemand,
        capture_webpage,
        Out::WebpageCaptureReceipt,
    ),
    create(
        "import-resource",
        Cat::Content,
        Tier::OnDemand,
        import_resource,
        Out::ResourceReceipt,
    ),
    durable(
        "import-media",
        Cat::Content,
        Tier::OnDemand,
        None,
        &[],
        import_media,
        Out::Video,
    ),
    // Explicit Sections, Groups & Arrangement
    create(
        "create-section",
        Cat::Structure,
        Tier::OnDemand,
        create_section,
        Out::SpaceEditReceipt,
    ),
    mutate(
        "update-section",
        Cat::Structure,
        update_section,
        Out::SpaceEditReceipt,
    ),
    mutate(
        "dissolve-section",
        Cat::Structure,
        dissolve_section,
        Out::SpaceEditReceipt,
    ),
    mutate(
        "move-nodes-to-section",
        Cat::Structure,
        move_nodes_to_section,
        Out::SpaceEditReceipt,
    ),
    create(
        "create-group",
        Cat::Structure,
        Tier::OnDemand,
        create_group,
        Out::SpaceEditReceipt,
    ),
    mutate(
        "update-group",
        Cat::Structure,
        update_group,
        Out::SpaceEditReceipt,
    ),
    mutate(
        "dissolve-group",
        Cat::Structure,
        dissolve_group,
        Out::SpaceEditReceipt,
    ),
    mutate(
        "arrange-nodes",
        Cat::Structure,
        arrange_nodes,
        Out::SpaceEditReceipt,
    ),
    // Knowledge Graph & Maintenance
    query(
        "list-object-types",
        Cat::Knowledge,
        Tier::OnDemand,
        empty,
        Out::ObjectTypes,
    ),
    query(
        "list-relations",
        Cat::Knowledge,
        Tier::OnDemand,
        relations,
        Out::SpaceRelations,
    ),
    query(
        "list-provenance",
        Cat::Knowledge,
        Tier::OnDemand,
        provenance,
        Out::Provenance,
    ),
    query(
        "list-node-annotations",
        Cat::Knowledge,
        Tier::OnDemand,
        node,
        Out::NodeAnnotations,
    ),
    query(
        "list-knowledge-events",
        Cat::Knowledge,
        Tier::OnDemand,
        knowledge_events,
        Out::KnowledgeEvents,
    ),
    query(
        "find-relation-path",
        Cat::Knowledge,
        Tier::OnDemand,
        relation_path,
        Out::RelationPath,
    ),
    query(
        "list-knowledge-health",
        Cat::Knowledge,
        Tier::OnDemand,
        knowledge_health,
        Out::KnowledgeHealth,
    ),
    mutate(
        "review-provenance",
        Cat::Knowledge,
        review_provenance,
        Out::ProvenanceReview,
    ),
    create(
        "commit-knowledge-changes",
        Cat::Knowledge,
        Tier::OnDemand,
        knowledge_changes,
        Out::KnowledgeChangeReceipt,
    ),
    // Async Generation & Rendering
    query(
        "list-ai-models",
        Cat::Generation,
        Tier::OnDemand,
        ai_models,
        Out::AiModels,
    ),
    optionally_grounded(durable(
        "generate-document",
        Cat::Derivation,
        Tier::CanvasOnly,
        Some((ExecutionCapability::TextGeneration, RoutingPurpose::Agent)),
        &[Input::Knowledge],
        purpose,
        Out::Document,
    )),
    optionally_grounded(durable(
        "render-document",
        Cat::Content,
        Tier::OnDemand,
        None,
        &[Input::Knowledge],
        render_document,
        Out::Document,
    )),
    durable(
        "translate-document",
        Cat::Derivation,
        Tier::OnDemand,
        Some((
            ExecutionCapability::TextGeneration,
            RoutingPurpose::Translation,
        )),
        &[Input::Knowledge],
        translate_document,
        Out::Document,
    ),
    optionally_grounded(durable(
        "generate-image",
        Cat::Generation,
        Tier::OnDemand,
        Some((
            ExecutionCapability::ImageGeneration,
            RoutingPurpose::ImageGeneration,
        )),
        &[Input::Knowledge],
        image,
        Out::Image,
    )),
    optionally_grounded(collection_action(
        durable(
            "generate-video",
            Cat::Generation,
            Tier::OnDemand,
            Some((
                ExecutionCapability::VideoGeneration,
                RoutingPurpose::VideoGeneration,
            )),
            &[Input::Knowledge],
            video,
            Out::Video,
        ),
        SpaceActionCollectionInput {
            kind: "image",
            role: "source",
            max_items: 10,
        },
    )),
    durable(
        "add-video-subtitles",
        Cat::VideoEditing,
        Tier::CanvasOnly,
        None,
        &[Input::Video],
        subtitles,
        Out::Video,
    ),
];

/// A generation: selected resources ground it when there are any, and its prompt is enough when
/// there are none.
const fn optionally_grounded(mut definition: SpaceActionDefinition) -> SpaceActionDefinition {
    definition.min_inputs = 0;
    definition
}

const fn collection_action(
    mut definition: SpaceActionDefinition,
    collection: SpaceActionCollectionInput,
) -> SpaceActionDefinition {
    definition.collection_input = Some(collection);
    definition
}
