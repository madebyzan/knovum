use std::collections::HashSet;

use serde_json::{json, Value};
use sqlx::{Sqlite, Transaction};
use uuid::Uuid;

use super::{
    collect_descendant_domain_nodes, commit_snapshot, require_group, require_section,
    resolve_domain_node_ids, trim_title,
};
use crate::{
    foundation::app_error::AppError,
    spaces::{
        actions::catalog::parameters::{
            ArrangeNodesParameters, CreateGroupParameters, DissolveGroupParameters,
            UpdateGroupParameters,
        },
        authorization::Principal,
        db,
        structure::{
            self,
            edit_contract::{AutoLayoutOrder, SpaceEditCommand},
            history, repository, StructureNode, CONTENT_GAP,
        },
    },
};

const SECTION_ARRANGE_DEFAULT_GAP: f64 = 32.0;

pub(crate) async fn create_group(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    space_id: &str,
    parameters: &Value,
) -> Result<Value, AppError> {
    let input: CreateGroupParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    let title = trim_title("create-group", &input.title)?;
    let (mut snapshot, revision) = repository::load_in_transaction(tx, space_id).await?;
    let pairs =
        resolve_domain_node_ids(tx, space_id, &snapshot, "create-group", &input.node_ids).await?;
    if pairs.len() < 2 {
        return Err(AppError::invalid(
            "create-group requires at least 2 distinct sibling nodeIds",
        ));
    }
    let domain_ids: Vec<String> = pairs.iter().map(|(node_id, _)| node_id.clone()).collect();
    let structure_ids: Vec<String> = pairs.iter().map(|(_, sid)| sid.clone()).collect();
    let group_id = Uuid::new_v4().to_string();

    let before = history::capture(tx, space_id, &snapshot).await?;
    structure::plan_edit(
        &SpaceEditCommand::GroupCreate {
            group_id: group_id.clone(),
            root_ids: structure_ids,
            title: title.clone(),
        },
        &mut snapshot,
    )?;
    let edit_revision = commit_snapshot(tx, space_id, revision, &before, &mut snapshot).await?;
    Ok(json!({
        "groupId": group_id,
        "title": title,
        "nodeIds": domain_ids,
        "editRevision": edit_revision,
        "principal": { "kind": principal.kind, "id": principal.id },
    }))
}

pub(crate) async fn update_group(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    space_id: &str,
    parameters: &Value,
) -> Result<Value, AppError> {
    let input: UpdateGroupParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    let group_id = input.group_id.trim().to_owned();
    if group_id.is_empty() {
        return Err(AppError::invalid("update-group requires groupId"));
    }
    if input.title.is_none() && input.locked.is_none() {
        return Err(AppError::invalid(
            "update-group requires at least one of title or locked",
        ));
    }
    let (mut snapshot, revision) = repository::load_in_transaction(tx, space_id).await?;
    require_group(&snapshot, &group_id)?;
    let before = history::capture(tx, space_id, &snapshot).await?;

    if input.locked == Some(false) {
        structure::plan_edit(
            &SpaceEditCommand::StructureSetLock {
                root_ids: vec![group_id.clone()],
                locked: false,
            },
            &mut snapshot,
        )?;
    }
    if let Some(raw_title) = input.title.as_deref() {
        let title = trim_title("update-group", raw_title)?;
        structure::plan_edit(
            &SpaceEditCommand::ContainerRename {
                structure_node_id: group_id.clone(),
                title,
            },
            &mut snapshot,
        )?;
    }
    if input.locked == Some(true) {
        structure::plan_edit(
            &SpaceEditCommand::StructureSetLock {
                root_ids: vec![group_id.clone()],
                locked: true,
            },
            &mut snapshot,
        )?;
    }

    let edit_revision = commit_snapshot(tx, space_id, revision, &before, &mut snapshot).await?;
    let (title, locked) = match require_group(&snapshot, &group_id)? {
        StructureNode::Group { title, locked, .. } => (title.clone(), *locked),
        _ => unreachable!(),
    };
    Ok(json!({
        "groupId": group_id,
        "title": title,
        "locked": locked,
        "editRevision": edit_revision,
        "principal": { "kind": principal.kind, "id": principal.id },
    }))
}

pub(crate) async fn dissolve_group(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    space_id: &str,
    parameters: &Value,
) -> Result<Value, AppError> {
    let input: DissolveGroupParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    let group_id = input.group_id.trim().to_owned();
    if group_id.is_empty() {
        return Err(AppError::invalid("dissolve-group requires groupId"));
    }
    let (mut snapshot, revision) = repository::load_in_transaction(tx, space_id).await?;
    require_group(&snapshot, &group_id)?;
    let preserved_node_ids = collect_descendant_domain_nodes(&snapshot, &group_id);
    let before = history::capture(tx, space_id, &snapshot).await?;
    structure::plan_edit(
        &SpaceEditCommand::GroupDissolve {
            root_ids: vec![group_id.clone()],
        },
        &mut snapshot,
    )?;
    let edit_revision = commit_snapshot(tx, space_id, revision, &before, &mut snapshot).await?;
    Ok(json!({
        "dissolvedGroupId": group_id,
        "preservedNodeIds": preserved_node_ids,
        "editRevision": edit_revision,
        "principal": { "kind": principal.kind, "id": principal.id },
    }))
}

pub(crate) async fn arrange_nodes(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    space_id: &str,
    parameters: &Value,
) -> Result<Value, AppError> {
    let input: ArrangeNodesParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    let section_id = input
        .section_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned);
    let target_count = usize::from(input.node_ids.is_some())
        + usize::from(section_id.is_some())
        + usize::from(input.section_ids.is_some());
    if target_count != 1 {
        return Err(AppError::invalid(
            "arrange-nodes requires exactly one of nodeIds, sectionId, or sectionIds",
        ));
    }

    let (mut snapshot, revision) = repository::load_in_transaction(tx, space_id).await?;
    let (root_ids, arranged_node_ids, arranged_section_ids, order, gap) = if let Some(ref sec_id) =
        section_id
    {
        require_section(&snapshot, sec_id)?;
        let children: Vec<String> = snapshot
            .structure
            .iter()
            .filter(|node| node.parent_id() == Some(sec_id.as_str()))
            .map(|node| node.id().to_owned())
            .collect();
        if children.len() < 2 {
            return Err(AppError::invalid(
                "arrange-nodes requires at least 2 direct children in the target Section",
            ));
        }
        let child_set: HashSet<&str> = children.iter().map(String::as_str).collect();
        let domain_ids: Vec<String> = snapshot
            .structure
            .iter()
            .filter_map(|node| match node {
                StructureNode::Content { id, node_id, .. } if child_set.contains(id.as_str()) => {
                    Some(node_id.clone())
                }
                _ => None,
            })
            .collect();
        (
            children,
            domain_ids,
            Vec::new(),
            AutoLayoutOrder::ReadingOrder,
            input.gap.unwrap_or(SECTION_ARRANGE_DEFAULT_GAP),
        )
    } else if let Some(raw_section_ids) = input.section_ids.as_deref() {
        let mut seen = HashSet::new();
        let mut resolved = Vec::with_capacity(raw_section_ids.len());
        for raw_id in raw_section_ids {
            let sec_id = raw_id.trim();
            if sec_id.is_empty() {
                return Err(AppError::invalid(
                    "arrange-nodes sectionIds must not contain empty IDs",
                ));
            }
            if seen.insert(sec_id.to_owned()) {
                require_section(&snapshot, sec_id)?;
                resolved.push(sec_id.to_owned());
            }
        }
        if resolved.len() < 2 {
            return Err(AppError::invalid(
                "arrange-nodes requires at least 2 distinct sibling sectionIds",
            ));
        }
        (
            resolved.clone(),
            Vec::new(),
            resolved,
            AutoLayoutOrder::Explicit,
            input.gap.unwrap_or(CONTENT_GAP),
        )
    } else {
        let raw_ids = input.node_ids.as_deref().unwrap_or_default();
        let pairs =
            resolve_domain_node_ids(tx, space_id, &snapshot, "arrange-nodes", raw_ids).await?;
        if pairs.len() < 2 {
            return Err(AppError::invalid(
                "arrange-nodes requires at least 2 distinct sibling nodeIds",
            ));
        }
        let domain_ids: Vec<String> = pairs.iter().map(|(node_id, _)| node_id.clone()).collect();
        let structure_ids: Vec<String> = pairs.iter().map(|(_, sid)| sid.clone()).collect();
        (
            structure_ids,
            domain_ids,
            Vec::new(),
            AutoLayoutOrder::Explicit,
            input.gap.unwrap_or(CONTENT_GAP),
        )
    };

    let before = history::capture(tx, space_id, &snapshot).await?;
    structure::plan_edit(
        &SpaceEditCommand::StructureAutoLayout {
            root_ids,
            flow: input.mode.to_auto_layout_flow(),
            gap,
            order,
        },
        &mut snapshot,
    )?;

    if let Some(ref sec_id) = section_id {
        structure::plan_edit(
            &SpaceEditCommand::SectionFit {
                structure_node_id: sec_id.clone(),
            },
            &mut snapshot,
        )?;
    }

    let edit_revision = commit_snapshot(tx, space_id, revision, &before, &mut snapshot).await?;
    Ok(json!({
        "arrangedNodeIds": arranged_node_ids,
        "arrangedSectionIds": arranged_section_ids,
        "sectionId": section_id,
        "mode": input.mode,
        "editRevision": edit_revision,
        "principal": { "kind": principal.kind, "id": principal.id },
    }))
}
