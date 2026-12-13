use std::collections::HashSet;

use super::{
    super::{
        edit_contract::SpaceRect,
        planner::{
            bounds::{bounds_for_roots, merge, root_bounds},
            section::{
                frame_for_bounds, resize, SECTION_MARGIN, SECTION_MINIMUM_HEIGHT,
                SECTION_MINIMUM_WIDTH, SECTION_TITLE_CLEARANCE,
            },
            tree_policy::Index,
        },
        repository::SpaceStructureSnapshot,
        StructureLayout,
    },
    fallback_below, find_grid_slot, grid_row_width,
};

/// Bounded column target for grid-aware placement inside a Section.
const SECTION_GRID_COLUMNS: u32 = 4;

/// Computes the next clear world `(x, y)` inside `section_id` using grid-aware spacing that avoids
/// overlapping existing direct children (excluding any `exclude_structure_ids`).
pub(crate) fn place_in_section(
    snapshot: &SpaceStructureSnapshot,
    section_id: &str,
    width: f64,
    height: f64,
    exclude_structure_ids: &HashSet<&str>,
) -> Result<(f64, f64), String> {
    let index = Index::new(&snapshot.structure, &snapshot.layouts);
    let section_node = index.node(&snapshot.structure, section_id)?;
    if section_node.kind_name() != "section" {
        return Err(format!("Section not found: {section_id}"));
    }
    let layout_idx = index
        .layout_index_by_structure_node_id
        .get(section_id)
        .copied()
        .ok_or_else(|| format!("Section layout missing: {section_id}"))?;
    let StructureLayout::Section { position, size, .. } = &snapshot.layouts[layout_idx] else {
        return Err(format!("Section layout missing: {section_id}"));
    };
    let origin_x = position.x + SECTION_MARGIN;
    let origin_y = position.y + SECTION_TITLE_CLEARANCE;
    let children = index
        .children_by_parent_id
        .get(&Some(section_id.to_owned()))
        .cloned()
        .unwrap_or_default();
    let occupied = children
        .iter()
        .filter(|child_id| !exclude_structure_ids.contains(child_id.as_str()))
        .map(|child_id| root_bounds(&snapshot.structure, &snapshot.layouts, &index, child_id))
        .collect::<Result<Vec<_>, _>>()?;
    if occupied.is_empty() {
        return Ok((origin_x, origin_y));
    }
    let default_row_width = grid_row_width(width, SECTION_MARGIN, SECTION_GRID_COLUMNS);
    let inner_width = (size.width - 2.0 * SECTION_MARGIN).max(width);
    let row_width = inner_width.max(default_row_width);
    let field = occupied
        .iter()
        .fold(None, |all, item| Some(merge(all, *item)))
        .expect("occupied is non-empty");
    match find_grid_slot(
        &occupied,
        origin_x,
        origin_y,
        width,
        height,
        SECTION_MARGIN,
        row_width,
    ) {
        Some(point) => Ok(point),
        None => fallback_below(&field, width, height, SECTION_MARGIN),
    }
}

/// Expands a non-auto-layout Section frame so all direct children sit cleanly inside with standard
/// margins, preserving every child's world position. Auto-layout Sections settle on save.
pub(crate) fn expand_section_frame_to_children(
    snapshot: &mut SpaceStructureSnapshot,
    section_id: &str,
) -> Result<(), String> {
    let index = Index::new(&snapshot.structure, &snapshot.layouts);
    if index.node(&snapshot.structure, section_id)?.kind_name() != "section" {
        return Err(format!("Section not found: {section_id}"));
    }
    let layout_idx = index
        .layout_index_by_structure_node_id
        .get(section_id)
        .copied()
        .ok_or_else(|| format!("Section layout missing: {section_id}"))?;
    let StructureLayout::Section {
        position,
        size,
        auto_layout,
        ..
    } = &snapshot.layouts[layout_idx]
    else {
        return Err(format!("Section layout missing: {section_id}"));
    };
    if *auto_layout {
        return Ok(());
    }
    let children = index
        .children_by_parent_id
        .get(&Some(section_id.to_owned()))
        .cloned()
        .unwrap_or_default();
    let Some(children_bounds) =
        bounds_for_roots(&snapshot.structure, &snapshot.layouts, &index, &children)?
    else {
        return Ok(());
    };
    let needed = frame_for_bounds(children_bounds);
    let new_x = position.x.min(needed.x);
    let new_y = position.y.min(needed.y);
    let current_right = position.x + size.width;
    let current_bottom = position.y + size.height;
    let needed_right = needed.x + needed.width;
    let needed_bottom = needed.y + needed.height;
    let new_width = (current_right.max(needed_right) - new_x).max(SECTION_MINIMUM_WIDTH);
    let new_height = (current_bottom.max(needed_bottom) - new_y).max(SECTION_MINIMUM_HEIGHT);
    if (new_x - position.x).abs() < 1e-6
        && (new_y - position.y).abs() < 1e-6
        && (new_width - size.width).abs() < 1e-6
        && (new_height - size.height).abs() < 1e-6
    {
        return Ok(());
    }
    resize(
        snapshot,
        section_id,
        &SpaceRect {
            x: new_x,
            y: new_y,
            width: new_width,
            height: new_height,
        },
    )?;
    Ok(())
}
