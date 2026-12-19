use std::collections::HashSet;

mod reparent;
mod section;

pub(crate) use reparent::{move_structure_nodes_to_root, place_structure_nodes_into_section};
pub(crate) use section::{expand_section_frame_to_children, place_in_section};

use super::{
    geometry::MAX_COORDINATE,
    planner::{
        bounds::{bounds_for_roots, merge, root_bounds, Bounds},
        tree_policy::Index,
    },
    StructureLayout, StructureNode,
};

/// Clearance kept between canvas content, both around a placement and between siblings placed as
/// one group.
pub(crate) const CONTENT_GAP: f64 = 48.0;

/// How far a derived field is followed, in rows and in columns, before reporting no room left.
const FIELD_LIMIT: u32 = 32;

/// Bounded column target for sequential ungrounded root insertions so batches wrap into a
/// readable multi-row grid rather than extending infinitely along `+X`.
const ROOT_GRID_COLUMNS: u32 = 4;

/// Upper bound on skyline row scans to keep placement strictly bounded in time.
const MAX_GRID_ROWS: usize = 256;

/// A block of derived content looking for its place in the field beside its sources.
pub(crate) struct DerivedBlock<'a> {
    pub(crate) source_node_ids: &'a [String],
    /// Content that belongs to the block itself: it was reserved before the block could be sized,
    /// so it must not block its own placement.
    pub(crate) placed_node_ids: &'a [String],
    /// Derived outputs the sources already carry, which decide how wide the field is.
    pub(crate) siblings: usize,
    pub(crate) width: f64,
    pub(crate) height: f64,
}

/// Places content that has no source to sit beside into a bounded multi-row grid on the root
/// canvas, avoiding overlap with existing root items without shifting anything already placed.
pub(crate) fn place_new_content(
    structure: &[StructureNode],
    layouts: &[StructureLayout],
    width: f64,
    height: f64,
) -> Result<(f64, f64), String> {
    place_new_content_excluding(structure, layouts, width, height, &HashSet::new())
}

/// Same as `place_new_content`, excluding root items whose structure node IDs appear in
/// `exclude_structure_ids` (used when grid-placing transferred nodes without cloning the snapshot).
pub(crate) fn place_new_content_excluding(
    structure: &[StructureNode],
    layouts: &[StructureLayout],
    width: f64,
    height: f64,
    exclude_structure_ids: &HashSet<&str>,
) -> Result<(f64, f64), String> {
    let index = Index::new(structure, layouts);
    let occupied = structure
        .iter()
        .filter(|node| node.parent_id().is_none() && !exclude_structure_ids.contains(node.id()))
        .map(|node| root_bounds(structure, layouts, &index, node.id()))
        .collect::<Result<Vec<_>, _>>()?;
    let Some(field) = occupied
        .iter()
        .fold(None, |all, item| Some(merge(all, *item)))
    else {
        return Ok((0.0, 0.0));
    };
    let row_width = grid_row_width(width, CONTENT_GAP, ROOT_GRID_COLUMNS);
    match find_grid_slot(
        &occupied,
        field.left,
        field.top,
        width,
        height,
        CONTENT_GAP,
        row_width,
    ) {
        Some(point) => Ok(point),
        None => fallback_below(&field, width, height, CONTENT_GAP),
    }
}

/// Places a block of derived content into its sources' field.
pub(crate) fn place_derived_content(
    structure: &[StructureNode],
    layouts: &[StructureLayout],
    block: &DerivedBlock<'_>,
) -> Result<(f64, f64), String> {
    if block.source_node_ids.is_empty() && block.placed_node_ids.is_empty() {
        return place_new_content(structure, layouts, block.width, block.height);
    }
    let index = Index::new(structure, layouts);
    let sources = block
        .source_node_ids
        .iter()
        .map(|node_id| {
            structure_id(structure, node_id)
                .ok_or_else(|| format!("canvas-placement-invalid: source {node_id} has no layout"))
        })
        .collect::<Result<Vec<_>, _>>()?;
    let placed = block
        .placed_node_ids
        .iter()
        .filter_map(|node_id| structure_id(structure, node_id))
        .collect::<Vec<_>>();
    let occupied = structure
        .iter()
        .filter(|node| {
            node.parent_id().is_none() && !placed.iter().any(|id| id.as_str() == node.id())
        })
        .map(|node| root_bounds(structure, layouts, &index, node.id()))
        .collect::<Result<Vec<_>, _>>()?;
    let anchor = if sources.is_empty() {
        let Some(bounds) = occupied
            .iter()
            .fold(None, |all, item| Some(merge(all, *item)))
        else {
            return Ok((0.0, 0.0));
        };
        bounds
    } else {
        bounds_for_roots(structure, layouts, &index, &sources)?
            .ok_or("canvas-placement-invalid: source has no visible bounds")?
    };
    let columns = field_columns(block.siblings);
    for row in 0..FIELD_LIMIT {
        for column in 0..columns {
            let x = anchor.right + CONTENT_GAP + f64::from(column) * (block.width + CONTENT_GAP);
            let y = anchor.top + f64::from(row) * (block.height + CONTENT_GAP);
            let candidate = Bounds {
                left: x,
                top: y,
                right: x + block.width,
                bottom: y + block.height,
            };
            if !within_coordinates(&candidate) {
                continue;
            }
            if occupied
                .iter()
                .all(|existing| !intersects_with_gap(&candidate, existing, CONTENT_GAP))
            {
                return Ok((x, y));
            }
        }
    }
    Err("canvas-placement-unavailable: the field beside the sources is full".into())
}

pub(super) fn grid_row_width(item_width: f64, gap: f64, columns: u32) -> f64 {
    let cols = columns.max(1);
    f64::from(cols) * item_width + f64::from(cols - 1) * gap
}

/// Skyline/shelf grid scan from `(origin_x, origin_y)` within `row_width`.
pub(super) fn find_grid_slot(
    occupied: &[Bounds],
    origin_x: f64,
    origin_y: f64,
    width: f64,
    height: f64,
    gap: f64,
    row_width: f64,
) -> Option<(f64, f64)> {
    let max_row_right = origin_x + row_width.max(width);
    let mut y = origin_y;
    for _ in 0..MAX_GRID_ROWS {
        let mut x = origin_x;
        let mut next_row_y = f64::INFINITY;
        while x + width <= max_row_right + 1e-6 {
            let candidate = Bounds {
                left: x,
                top: y,
                right: x + width,
                bottom: y + height,
            };
            if !within_coordinates(&candidate) {
                break;
            }
            let mut max_blocker_right = None::<f64>;
            for existing in occupied {
                if intersects_with_gap(&candidate, existing, gap) {
                    next_row_y = next_row_y.min(existing.bottom + gap);
                    max_blocker_right = Some(
                        max_blocker_right.map_or(existing.right, |prev| prev.max(existing.right)),
                    );
                }
            }
            let Some(blocker_right) = max_blocker_right else {
                return Some((x, y));
            };
            let next_x = blocker_right + gap;
            if next_x <= x + 1e-6 {
                break;
            }
            x = next_x;
        }
        let stepped = if next_row_y.is_finite() && next_row_y > y + 1e-6 {
            next_row_y
        } else {
            y + height + gap
        };
        if stepped.abs() > MAX_COORDINATE {
            break;
        }
        y = stepped;
    }
    None
}

pub(super) fn fallback_below(
    field: &Bounds,
    width: f64,
    height: f64,
    gap: f64,
) -> Result<(f64, f64), String> {
    let x = field.left;
    let y = field.bottom + gap;
    let candidate = Bounds {
        left: x,
        top: y,
        right: x + width,
        bottom: y + height,
    };
    if !within_coordinates(&candidate) {
        return Err("canvas-placement-unavailable: canvas coordinate bounds exceeded".into());
    }
    Ok((x, y))
}

fn within_coordinates(bounds: &Bounds) -> bool {
    bounds.left.abs() <= MAX_COORDINATE
        && bounds.top.abs() <= MAX_COORDINATE
        && bounds.right.abs() <= MAX_COORDINATE
        && bounds.bottom.abs() <= MAX_COORDINATE
}

fn field_columns(siblings: usize) -> u32 {
    let count = u32::try_from(siblings.saturating_add(1)).unwrap_or(FIELD_LIMIT);
    (1..=FIELD_LIMIT)
        .find(|columns| columns * columns >= count)
        .unwrap_or(FIELD_LIMIT)
}

fn structure_id(structure: &[StructureNode], node_id: &str) -> Option<String> {
    structure.iter().find_map(|node| match node {
        StructureNode::Content {
            id,
            node_id: resource_id,
            ..
        } if resource_id == node_id => Some(id.clone()),
        _ => None,
    })
}

fn intersects_with_gap(left: &Bounds, right: &Bounds, gap: f64) -> bool {
    left.left < right.right + gap
        && left.right + gap > right.left
        && left.top < right.bottom + gap
        && left.bottom + gap > right.top
}

#[cfg(test)]
mod tests;
