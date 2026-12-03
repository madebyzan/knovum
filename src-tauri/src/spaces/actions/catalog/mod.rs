mod definition;
pub(crate) mod parameters;

use crate::ai::contracts::{ExecutionCapability, RoutingPurpose};

use super::{
    SpaceActionCollectionInput, SpaceActionDefinition, SpaceActionInputRole as Input,
    SpaceActionOutputContract as Output,
};
use definition::{action, immediate_action, immediate_mutation_action, query_action};
use parameters::{
    ai_models, contents, create_node, delete_nodes, empty, image, image_layers, image_transform,
    knowledge_changes, knowledge_events, node, node_chunks, provenance, purpose, relation_path,
    relations, render_document, search, space_edit, subtitles, update_node, video,
};

pub(super) const ACTIONS: &[SpaceActionDefinition] = &[
    action(
        "upscale-image",
        None,
        None,
        &[Input::Image],
        image_transform,
        Output::Image,
    ),
    action(
        "generate-image-angle",
        None,
        None,
        &[Input::Image],
        image_transform,
        Output::Image,
    ),
    action(
        "remove-image-object",
        None,
        None,
        &[Input::Image],
        image_transform,
        Output::Image,
    ),
    action(
        "remove-image-background",
        None,
        None,
        &[Input::Image],
        image_transform,
        Output::Image,
    ),
    action(
        "extract-image-selection",
        None,
        None,
        &[Input::Image],
        image_transform,
        Output::Image,
    ),
    action(
        "generate-image-depth",
        None,
        None,
        &[Input::Image],
        image_transform,
        Output::Image,
    ),
    action(
        "split-image-layers",
        None,
        None,
        &[Input::Image],
        image_layers,
        Output::Image,
    ),
    action(
        "slice-sticker-sheet",
        None,
        None,
        &[Input::Image],
        empty,
        Output::Image,
    ),
    immediate_action("create-node", &[], create_node, Output::ResourceReceipt),
    immediate_mutation_action("update-node", update_node, Output::ResourceReceipt),
    immediate_mutation_action("delete-nodes", delete_nodes, Output::ResourceReceipt),
    immediate_action(
        "commit-knowledge-changes",
        &[],
        knowledge_changes,
        Output::KnowledgeChangeReceipt,
    ),
    immediate_mutation_action("edit-space-structure", space_edit, Output::SpaceEditReceipt),
    query_action(
        "list-space-resources",
        None,
        None,
        &[],
        contents,
        Output::SpaceResources,
    ),
    query_action(
        "search-knowledge",
        None,
        None,
        &[],
        search,
        Output::SearchResults,
    ),
    query_action("read-node", None, None, &[], node, Output::KnowledgeNode),
    query_action(
        "read-node-chunks",
        None,
        None,
        &[],
        node_chunks,
        Output::NodeChunks,
    ),
    query_action(
        "list-object-types",
        None,
        None,
        &[],
        empty,
        Output::ObjectTypes,
    ),
    query_action(
        "list-relations",
        None,
        None,
        &[],
        relations,
        Output::SpaceRelations,
    ),
    query_action(
        "list-provenance",
        None,
        None,
        &[],
        provenance,
        Output::Provenance,
    ),
    query_action(
        "list-node-annotations",
        None,
        None,
        &[],
        node,
        Output::Provenance,
    ),
    query_action(
        "list-knowledge-events",
        None,
        None,
        &[],
        knowledge_events,
        Output::KnowledgeEvents,
    ),
    query_action(
        "find-relation-path",
        None,
        None,
        &[],
        relation_path,
        Output::RelationPath,
    ),
    query_action(
        "list-ai-models",
        None,
        None,
        &[],
        ai_models,
        Output::AiModels,
    ),
    optionally_grounded(action(
        "generate-document",
        Some(ExecutionCapability::TextGeneration),
        Some(RoutingPurpose::Agent),
        &[Input::Knowledge],
        purpose,
        Output::Document,
    )),
    optionally_grounded(action(
        "render-document",
        None,
        None,
        &[Input::Knowledge],
        render_document,
        Output::Document,
    )),
    optionally_grounded(action(
        "generate-image",
        Some(ExecutionCapability::ImageGeneration),
        Some(RoutingPurpose::ImageGeneration),
        &[Input::Knowledge],
        image,
        Output::Image,
    )),
    optionally_grounded(collection_action(
        action(
            "generate-video",
            Some(ExecutionCapability::VideoGeneration),
            Some(RoutingPurpose::VideoGeneration),
            &[Input::Knowledge],
            video,
            Output::Video,
        ),
        SpaceActionCollectionInput {
            kind: "image",
            role: "source",
            max_items: 10,
        },
    )),
    action(
        "add-video-subtitles",
        None,
        None,
        &[Input::Video],
        subtitles,
        Output::Video,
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
