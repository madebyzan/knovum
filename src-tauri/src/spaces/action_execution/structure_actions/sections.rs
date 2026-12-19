use serde_json::{json, Value};
use sqlx::{Sqlite, Transaction};
use uuid::Uuid;

use super::{
    collect_descendant_domain_nodes, commit_snapshot, require_section, resolve_domain_node_ids,
    trim_title,
};
use crate::{
    foundation::app_error::AppError,
    spaces::{
        actions::catalog::parameters::{
            CreateSectionParameters, DissolveSectionParameters, MoveNodesToSectionParameters,
            UpdateSectionParameters,
        },
        authorization::Principal,
        db,
        structure::{
            self,
            edit_contract::{FieldUpdate, SpaceEditCommand, SpaceRect},
            history, move_structure_nodes_to_root, place_structure_nodes_into_section, repository,
            StructureLayout, StructureNode,
        },
    },
};

const DEFAULT_EMPTY_SECTION_WIDTH: f64 = 640.0;
const DEFAULT_EMPTY_SECTION_HEIGHT: f64 = 400.0;

pub(crate) async fn create_section(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    space_id: &str,
    parameters: &Value,
) -> Result<Value, AppError> {
    let input: CreateSectionParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    let title = trim_title("create-section", &input.title)?;
    let (mut snapshot, revision) = repository::load_in_transaction(tx, space_id).await?;
    let before = history::capture(tx, space_id, &snapshot).await?;
    let section_id = Uuid::new_v4().to_string();

    let requested_nodes = input.node_ids.unwrap_or_default();
    let wrapped_node_ids = if requested_nodes.is_empty() {
        create_empty_section(&mut snapshot, &section_id, &title)?;
        Vec::new()
    } else {
        let pairs =
            resolve_domain_node_ids(tx, space_id, &snapshot, "create-section", &requested_nodes)
                .await?;
        let domain_ids: Vec<String> = pairs.iter().map(|(node_id, _)| node_id.clone()).collect();
        let structure_ids: Vec<String> = pairs.iter().map(|(_, sid)| sid.clone()).collect();
        if can_wrap_in_place(&snapshot, &structure_ids) {
            structure::plan_edit(
                &SpaceEditCommand::SectionWrapSelection {
                    section_id: section_id.clone(),
                    title: title.clone(),
                    root_ids: structure_ids,
                },
                &mut snapshot,
            )?;
        } else {
            create_empty_section(&mut snapshot, &section_id, &title)?;
            place_structure_nodes_into_section(&mut snapshot, &section_id, &structure_ids)?;
        }
        domain_ids
    };

    if input.auto_layout {
        structure::plan_edit(
            &SpaceEditCommand::SectionUpdateLayout {
                structure_node_id: section_id.clone(),
                auto_layout: Some(true),
                aspect_locked: None,
                appearance: FieldUpdate::Keep,
            },
            &mut snapshot,
        )?;
    }

    let edit_revision = commit_snapshot(tx, space_id, revision, &before, &mut snapshot).await?;
    Ok(json!({
        "sectionId": section_id,
        "title": title,
        "nodeIds": wrapped_node_ids,
        "autoLayout": input.auto_layout,
        "editRevision": edit_revision,
        "principal": { "kind": principal.kind, "id": principal.id },
    }))
}

pub(crate) async fn update_section(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    space_id: &str,
    parameters: &Value,
) -> Result<Value, AppError> {
    let input: UpdateSectionParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    let section_id = input.section_id.trim().to_owned();
    if section_id.is_empty() {
        return Err(AppError::invalid("update-section requires sectionId"));
    }
    if input.title.is_none()
        && input.collapsed.is_none()
        && input.auto_layout.is_none()
        && input.fit != Some(true)
        && input.locked.is_none()
    {
        return Err(AppError::invalid(
            "update-section requires at least one of title, collapsed, autoLayout, fit, or locked",
        ));
    }

    let (mut snapshot, revision) = repository::load_in_transaction(tx, space_id).await?;
    require_section(&snapshot, &section_id)?;
    let before = history::capture(tx, space_id, &snapshot).await?;

    if input.locked == Some(false) {
        structure::plan_edit(
            &SpaceEditCommand::StructureSetLock {
                root_ids: vec![section_id.clone()],
                locked: false,
            },
            &mut snapshot,
        )?;
    }
    if let Some(raw_title) = input.title.as_deref() {
        let title = trim_title("update-section", raw_title)?;
        structure::plan_edit(
            &SpaceEditCommand::ContainerRename {
                structure_node_id: section_id.clone(),
                title,
            },
            &mut snapshot,
        )?;
    }
    if let Some(collapsed) = input.collapsed {
        structure::plan_edit(
            &SpaceEditCommand::SectionSetCollapsed {
                structure_node_id: section_id.clone(),
                collapsed,
            },
            &mut snapshot,
        )?;
    }
    if let Some(auto_layout) = input.auto_layout {
        structure::plan_edit(
            &SpaceEditCommand::SectionUpdateLayout {
                structure_node_id: section_id.clone(),
                auto_layout: Some(auto_layout),
                aspect_locked: None,
                appearance: FieldUpdate::Keep,
            },
            &mut snapshot,
        )?;
    }
    if input.fit == Some(true) {
        structure::plan_edit(
            &SpaceEditCommand::SectionFit {
                structure_node_id: section_id.clone(),
            },
            &mut snapshot,
        )?;
    }
    if input.locked == Some(true) {
        structure::plan_edit(
            &SpaceEditCommand::StructureSetLock {
                root_ids: vec![section_id.clone()],
                locked: true,
            },
            &mut snapshot,
        )?;
    }

    let edit_revision = commit_snapshot(tx, space_id, revision, &before, &mut snapshot).await?;
    let (title, locked) = match require_section(&snapshot, &section_id)? {
        StructureNode::Section { title, locked, .. } => (title.clone(), *locked),
        _ => unreachable!(),
    };
    let (collapsed, auto_layout) = snapshot
        .layouts
        .iter()
        .find_map(|layout| match layout {
            StructureLayout::Section {
                structure_node_id,
                collapsed,
                auto_layout,
                ..
            } if structure_node_id == &section_id => Some((*collapsed, *auto_layout)),
            _ => None,
        })
        .unwrap_or((false, false));

    Ok(json!({
        "sectionId": section_id,
        "title": title,
        "collapsed": collapsed,
        "autoLayout": auto_layout,
        "locked": locked,
        "editRevision": edit_revision,
        "principal": { "kind": principal.kind, "id": principal.id },
    }))
}

pub(crate) async fn dissolve_section(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    space_id: &str,
    parameters: &Value,
) -> Result<Value, AppError> {
    let input: DissolveSectionParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    let section_id = input.section_id.trim().to_owned();
    if section_id.is_empty() {
        return Err(AppError::invalid("dissolve-section requires sectionId"));
    }
    let (mut snapshot, revision) = repository::load_in_transaction(tx, space_id).await?;
    require_section(&snapshot, &section_id)?;
    let preserved_node_ids = collect_descendant_domain_nodes(&snapshot, &section_id);
    let before = history::capture(tx, space_id, &snapshot).await?;
    structure::plan_edit(
        &SpaceEditCommand::SectionDissolve {
            structure_node_id: section_id.clone(),
        },
        &mut snapshot,
    )?;
    let edit_revision = commit_snapshot(tx, space_id, revision, &before, &mut snapshot).await?;
    Ok(json!({
        "dissolvedSectionId": section_id,
        "preservedNodeIds": preserved_node_ids,
        "editRevision": edit_revision,
        "principal": { "kind": principal.kind, "id": principal.id },
    }))
}

pub(crate) async fn move_nodes_to_section(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    space_id: &str,
    parameters: &Value,
) -> Result<Value, AppError> {
    let input: MoveNodesToSectionParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    let (mut snapshot, revision) = repository::load_in_transaction(tx, space_id).await?;
    let pairs = resolve_domain_node_ids(
        tx,
        space_id,
        &snapshot,
        "move-nodes-to-section",
        &input.node_ids,
    )
    .await?;
    let domain_ids: Vec<String> = pairs.iter().map(|(node_id, _)| node_id.clone()).collect();
    let structure_ids: Vec<String> = pairs.iter().map(|(_, sid)| sid.clone()).collect();
    let target_section = input
        .section_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned);

    let before = history::capture(tx, space_id, &snapshot).await?;
    match target_section.as_deref() {
        Some(section_id) => {
            place_structure_nodes_into_section(&mut snapshot, section_id, &structure_ids)?;
        }
        None => {
            move_structure_nodes_to_root(&mut snapshot, &structure_ids)?;
        }
    }
    let edit_revision = commit_snapshot(tx, space_id, revision, &before, &mut snapshot).await?;
    Ok(json!({
        "sectionId": target_section,
        "movedNodeIds": domain_ids,
        "editRevision": edit_revision,
        "principal": { "kind": principal.kind, "id": principal.id },
    }))
}

fn can_wrap_in_place(
    snapshot: &repository::SpaceStructureSnapshot,
    structure_ids: &[String],
) -> bool {
    let mut shared_parent: Option<Option<&str>> = None;
    for sid in structure_ids {
        let Some(node) = snapshot.structure.iter().find(|n| n.id() == sid) else {
            return false;
        };
        let parent = node.parent_id();
        if let Some(pid) = parent {
            let is_section = snapshot
                .structure
                .iter()
                .any(|n| n.id() == pid && n.kind_name() == "section");
            if !is_section {
                return false;
            }
        }
        match shared_parent {
            None => shared_parent = Some(parent),
            Some(expected) if expected == parent => {}
            Some(_) => return false,
        }
    }
    shared_parent.is_some()
}

fn create_empty_section(
    snapshot: &mut repository::SpaceStructureSnapshot,
    section_id: &str,
    title: &str,
) -> Result<(), AppError> {
    let (x, y) = structure::place_new_content(
        &snapshot.structure,
        &snapshot.layouts,
        DEFAULT_EMPTY_SECTION_WIDTH,
        DEFAULT_EMPTY_SECTION_HEIGHT,
    )?;
    let root_order = snapshot
        .structure
        .iter()
        .filter(|node| node.parent_id().is_none())
        .count() as u32;
    structure::plan_edit(
        &SpaceEditCommand::SectionCreateEmpty {
            section_id: section_id.to_owned(),
            title: title.to_owned(),
            frame: SpaceRect {
                x,
                y,
                width: DEFAULT_EMPTY_SECTION_WIDTH,
                height: DEFAULT_EMPTY_SECTION_HEIGHT,
            },
            root_order,
        },
        snapshot,
    )?;
    Ok(())
}
