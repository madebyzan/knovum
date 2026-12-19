use std::collections::{HashMap, HashSet};

use super::super::{
    planner::{
        bounds::root_bounds,
        spatial::layout_keeping_world,
        tree_policy::{remove_empty_groups, require_editable, set_order, set_parent, Index},
    },
    SpaceStructureSnapshot, StructureLayout, StructureNode,
};
use super::{expand_section_frame_to_children, place_in_section};
use crate::foundation::app_error::AppError;

fn require_section(snapshot: &SpaceStructureSnapshot, section_id: &str) -> Result<(), AppError> {
    if !snapshot
        .structure
        .iter()
        .any(|node| matches!(node, StructureNode::Section { id, .. } if id == section_id))
    {
        return Err(AppError::invalid(format!(
            "Target Section `{section_id}` does not exist"
        )));
    }
    Ok(())
}

fn normalize_all_orders(structure: &mut [StructureNode]) {
    let mut by_parent: HashMap<Option<String>, Vec<usize>> = HashMap::new();
    for (idx, node) in structure.iter().enumerate() {
        by_parent
            .entry(node.parent_id().map(str::to_owned))
            .or_default()
            .push(idx);
    }
    for indices in by_parent.values_mut() {
        indices.sort_by_key(|&idx| structure[idx].order());
        for (order, &idx) in indices.iter().enumerate() {
            set_order(&mut structure[idx], order as u32);
        }
    }
}

pub(crate) fn place_structure_nodes_into_section(
    snapshot: &mut SpaceStructureSnapshot,
    section_id: &str,
    structure_ids: &[String],
) -> Result<(), AppError> {
    require_section(snapshot, section_id)?;
    let index = Index::new(&snapshot.structure, &snapshot.layouts);
    require_editable(&snapshot.structure, &index, section_id)?;
    for sid in structure_ids {
        require_editable(&snapshot.structure, &index, sid)?;
    }
    for sid in structure_ids {
        let already_direct_child = snapshot
            .structure
            .iter()
            .any(|node| node.id() == sid && node.parent_id() == Some(section_id));
        if already_direct_child {
            continue;
        }
        let cur_index = Index::new(&snapshot.structure, &snapshot.layouts);
        let bounds = root_bounds(&snapshot.structure, &snapshot.layouts, &cur_index, sid)?;
        let width = (bounds.right - bounds.left).max(1.0);
        let height = (bounds.bottom - bounds.top).max(1.0);
        let excl = HashSet::from([sid.as_str()]);
        let (wx, wy) = place_in_section(snapshot, section_id, width, height, &excl)?;
        let sec_idx = cur_index
            .layout_index_by_structure_node_id
            .get(section_id)
            .copied()
            .ok_or_else(|| AppError::invalid("Section layout missing"))?;
        let sec_pos = match &snapshot.layouts[sec_idx] {
            StructureLayout::Section { position, .. } => position.clone(),
            _ => return Err(AppError::invalid("Section layout missing")),
        };
        let next_order = snapshot
            .structure
            .iter()
            .filter(|node| node.parent_id() == Some(section_id))
            .count() as u32;
        for node in &mut snapshot.structure {
            if node.id() == sid {
                set_parent(node, Some(section_id.to_owned()));
                set_order(node, next_order);
                break;
            }
        }
        for layout in &mut snapshot.layouts {
            if layout.structure_node_id() == sid {
                match layout {
                    StructureLayout::Content { transform, .. }
                    | StructureLayout::Group { transform, .. } => {
                        transform.x = wx - sec_pos.x;
                        transform.y = wy - sec_pos.y;
                        transform.rotation = 0.0;
                        transform.scale = 1.0;
                    }
                    StructureLayout::Section { .. } => {
                        return Err(AppError::invalid(
                            "A Section cannot be placed inside a Section",
                        ));
                    }
                }
                break;
            }
        }
        expand_section_frame_to_children(snapshot, section_id)?;
    }
    remove_empty_groups(&mut snapshot.structure, &mut snapshot.layouts);
    normalize_all_orders(&mut snapshot.structure);
    Ok(())
}

pub(crate) fn move_structure_nodes_to_root(
    snapshot: &mut SpaceStructureSnapshot,
    structure_ids: &[String],
) -> Result<(), AppError> {
    let index = Index::new(&snapshot.structure, &snapshot.layouts);
    for id in structure_ids {
        require_editable(&snapshot.structure, &index, id)?;
    }
    let original_structure = snapshot.structure.clone();
    let original_layouts = snapshot.layouts.clone();
    let original_index = Index::new(&original_structure, &original_layouts);
    let mut next_order = snapshot
        .structure
        .iter()
        .filter(|node| node.parent_id().is_none())
        .count() as u32;
    for sid in structure_ids {
        let already_root = snapshot
            .structure
            .iter()
            .any(|node| node.id() == sid && node.parent_id().is_none());
        if already_root {
            continue;
        }
        let kept = layout_keeping_world(
            &original_structure,
            &original_layouts,
            &original_index,
            sid,
            None,
        )?;
        for node in &mut snapshot.structure {
            if node.id() == sid {
                set_parent(node, None);
                set_order(node, next_order);
                next_order += 1;
                break;
            }
        }
        for layout in &mut snapshot.layouts {
            if layout.structure_node_id() == sid {
                *layout = kept;
                break;
            }
        }
    }
    remove_empty_groups(&mut snapshot.structure, &mut snapshot.layouts);
    normalize_all_orders(&mut snapshot.structure);
    Ok(())
}
