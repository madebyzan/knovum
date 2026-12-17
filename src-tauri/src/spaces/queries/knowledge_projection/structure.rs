use std::collections::{BTreeMap, HashMap, HashSet};

use serde::Serialize;
use sqlx::SqliteConnection;

pub(crate) use super::structure_membership::{
    load_single_node_membership, section_descendant_node_ids,
};
use crate::spaces::{
    db,
    structure::{
        repository::{read_structure_graph, StructureGraph},
        Point, Size, StructureLayout, StructureNode,
    },
};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SpaceStructureOverview {
    pub(crate) space_id: String,
    pub(crate) edit_revision: i64,
    pub(crate) sections: Vec<SectionOverview>,
    pub(crate) groups: Vec<GroupOverview>,
    pub(crate) unsectioned_node_ids: Vec<String>,
    pub(crate) counts: StructureCounts,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SectionOverview {
    pub(crate) section_id: String,
    pub(crate) title: String,
    pub(crate) collapsed: bool,
    pub(crate) auto_layout: bool,
    pub(crate) locked: bool,
    pub(crate) position: Point,
    pub(crate) size: Size,
    pub(crate) order: u32,
    pub(crate) node_ids: Vec<String>,
    pub(crate) group_ids: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GroupOverview {
    pub(crate) group_id: String,
    pub(crate) title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) section_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) parent_group_id: Option<String>,
    pub(crate) locked: bool,
    pub(crate) order: u32,
    pub(crate) node_ids: Vec<String>,
    pub(crate) child_group_ids: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct StructureCounts {
    pub(crate) nodes: usize,
    pub(crate) sections: usize,
    pub(crate) groups: usize,
    pub(crate) unsectioned_nodes: usize,
}

/// Loads the read-only canvas structure overview (`get-structure`) with domain IDs only.
pub(crate) async fn load_structure_overview(
    connection: &mut SqliteConnection,
    space_id: &str,
) -> Result<SpaceStructureOverview, String> {
    let active_space: Option<String> =
        sqlx::query_scalar("SELECT id FROM spaces WHERE id=$1 AND archived_at IS NULL")
            .bind(space_id)
            .fetch_optional(&mut *connection)
            .await
            .map_err(db::sql_error)?;
    if active_space.is_none() {
        return Err("space-unavailable: current Space does not exist or is archived".into());
    }
    let edit_revision: i64 =
        sqlx::query_scalar("SELECT revision FROM spaces_edit_state WHERE space_id=$1")
            .bind(space_id)
            .fetch_optional(&mut *connection)
            .await
            .map_err(db::sql_error)?
            .unwrap_or(0);
    let visible_node_ids: HashSet<String> = sqlx::query_scalar(
        "SELECT id FROM spaces_nodes WHERE space_id=$1 AND deleted_at IS NULL \
         AND kind NOT IN ('credential','portal')",
    )
    .bind(space_id)
    .fetch_all(&mut *connection)
    .await
    .map_err(db::sql_error)?
    .into_iter()
    .collect();

    let StructureGraph { nodes, layouts } = read_structure_graph(connection, space_id).await?;
    let layouts_by_id: HashMap<String, StructureLayout> = layouts
        .into_iter()
        .map(|layout| (layout.structure_node_id().to_owned(), layout))
        .collect();

    let by_id: HashMap<&str, &StructureNode> = nodes.iter().map(|n| (n.id(), n)).collect();
    let mut section_nodes: BTreeMap<String, Vec<String>> = BTreeMap::new();
    let mut section_groups: BTreeMap<String, Vec<String>> = BTreeMap::new();
    let mut group_nodes: BTreeMap<String, Vec<String>> = BTreeMap::new();
    let mut group_children: BTreeMap<String, Vec<String>> = BTreeMap::new();
    let mut unsectioned_node_ids = Vec::new();
    let mut total_visible_nodes = 0usize;

    for node in &nodes {
        match node {
            StructureNode::Content {
                parent_id, node_id, ..
            } => {
                if !visible_node_ids.contains(node_id) {
                    continue;
                }
                total_visible_nodes += 1;
                let (sec_id, grp_id, _) = resolve_node_ancestors(&by_id, parent_id.as_deref());
                if let Some(group_id) = grp_id {
                    group_nodes
                        .entry(group_id)
                        .or_default()
                        .push(node_id.clone());
                }
                if let Some(section_id) = sec_id {
                    section_nodes
                        .entry(section_id)
                        .or_default()
                        .push(node_id.clone());
                } else {
                    unsectioned_node_ids.push(node_id.clone());
                }
            }
            StructureNode::Group { id, parent_id, .. } => {
                if let Some(parent) = parent_id.as_deref() {
                    match by_id.get(parent) {
                        Some(StructureNode::Section { .. }) => {
                            section_groups
                                .entry(parent.to_owned())
                                .or_default()
                                .push(id.clone());
                        }
                        Some(StructureNode::Group { .. }) => {
                            group_children
                                .entry(parent.to_owned())
                                .or_default()
                                .push(id.clone());
                        }
                        _ => {}
                    }
                }
            }
            StructureNode::Section { .. } => {}
        }
    }

    let mut sections = Vec::new();
    let mut groups = Vec::new();
    for node in &nodes {
        match node {
            StructureNode::Section {
                id,
                order,
                locked,
                title,
                ..
            } => {
                let (position, size, collapsed, auto_layout) = match layouts_by_id.get(id) {
                    Some(StructureLayout::Section {
                        position,
                        size,
                        collapsed,
                        auto_layout,
                        ..
                    }) => (position.clone(), size.clone(), *collapsed, *auto_layout),
                    _ => (
                        Point { x: 0.0, y: 0.0 },
                        Size {
                            width: 240.0,
                            height: 160.0,
                        },
                        false,
                        false,
                    ),
                };
                sections.push(SectionOverview {
                    section_id: id.clone(),
                    title: title.clone(),
                    collapsed,
                    auto_layout,
                    locked: *locked,
                    position,
                    size,
                    order: *order,
                    node_ids: section_nodes.remove(id).unwrap_or_default(),
                    group_ids: section_groups.remove(id).unwrap_or_default(),
                });
            }
            StructureNode::Group {
                id,
                parent_id,
                order,
                locked,
                title,
            } => {
                let (sec_id, parent_grp, ancestor_locked) =
                    resolve_node_ancestors(&by_id, parent_id.as_deref());
                groups.push(GroupOverview {
                    group_id: id.clone(),
                    title: title.clone(),
                    section_id: sec_id,
                    parent_group_id: parent_grp,
                    locked: *locked || ancestor_locked,
                    order: *order,
                    node_ids: group_nodes.remove(id).unwrap_or_default(),
                    child_group_ids: group_children.remove(id).unwrap_or_default(),
                });
            }
            StructureNode::Content { .. } => {}
        }
    }

    let counts = StructureCounts {
        nodes: total_visible_nodes,
        sections: sections.len(),
        groups: groups.len(),
        unsectioned_nodes: unsectioned_node_ids.len(),
    };
    Ok(SpaceStructureOverview {
        space_id: space_id.to_owned(),
        edit_revision,
        sections,
        groups,
        unsectioned_node_ids,
        counts,
    })
}

fn resolve_node_ancestors<'a>(
    by_id: &HashMap<&str, &'a StructureNode>,
    mut parent_id: Option<&'a str>,
) -> (Option<String>, Option<String>, bool) {
    let mut section_id = None;
    let mut group_id = None;
    let mut ancestor_locked = false;
    let mut hops = 0;
    while let Some(pid) = parent_id {
        if hops >= 64 {
            break;
        }
        hops += 1;
        let Some(parent) = by_id.get(pid) else {
            break;
        };
        match parent {
            StructureNode::Group {
                id,
                parent_id: next,
                locked,
                ..
            } => {
                if *locked {
                    ancestor_locked = true;
                }
                if group_id.is_none() {
                    group_id = Some(id.clone());
                }
                parent_id = next.as_deref();
            }
            StructureNode::Section { id, locked, .. } => {
                if *locked {
                    ancestor_locked = true;
                }
                section_id = Some(id.clone());
                break;
            }
            StructureNode::Content { .. } => break,
        }
    }
    (section_id, group_id, ancestor_locked)
}
