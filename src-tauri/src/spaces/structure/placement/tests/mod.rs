use std::collections::HashSet;

use super::*;
use crate::spaces::structure::{
    planner::section::{SECTION_MARGIN, SECTION_TITLE_CLEARANCE},
    repository::SpaceStructureSnapshot,
    Point, Size,
};

fn block<'a>(
    sources: &'a [String],
    placed: &'a [String],
    siblings: usize,
    width: f64,
    height: f64,
) -> DerivedBlock<'a> {
    DerivedBlock {
        source_node_ids: sources,
        placed_node_ids: placed,
        siblings,
        width,
        height,
    }
}

#[test]
fn unanchored_content_is_placed_beside_sections() {
    let structure = vec![StructureNode::Section {
        id: "section".into(),
        parent_id: None,
        order: 0,
        locked: false,
        title: "Section".into(),
    }];
    let layouts = vec![StructureLayout::Section {
        structure_node_id: "section".into(),
        position: Point { x: 0.0, y: 0.0 },
        size: Size {
            width: 400.0,
            height: 300.0,
        },
        collapsed: false,
        appearance: None,
        auto_layout: false,
        aspect_locked: false,
    }];
    assert_eq!(
        place_new_content(&structure, &layouts, 280.0, 350.0).unwrap(),
        (448.0, 0.0)
    );
    assert_eq!(
        place_new_content(&[], &[], 280.0, 350.0).unwrap(),
        (0.0, 0.0)
    );
}

#[test]
fn content_being_placed_does_not_block_its_own_block() {
    // A derivation reserved one output beside its source before it knew the set would hold four,
    // so the set must be able to claim the area that output already sits in.
    let structure = vec![
        content("source", "source-node", 0),
        content("reserved", "reserved-node", 1),
    ];
    let layouts = vec![
        content_layout("source", 0.0, 0.0, 400.0, 300.0),
        content_layout("reserved", 448.0, 0.0, 320.0, 220.0),
    ];
    let sources = ["source-node".to_owned()];
    let placed = ["reserved-node".to_owned()];
    assert_eq!(
        place_derived_content(
            &structure,
            &layouts,
            &block(&sources, &placed, 0, 700.0, 500.0)
        )
        .unwrap(),
        (448.0, 0.0),
        "the set starts where its output sits"
    );
    assert_eq!(
        place_derived_content(&structure, &layouts, &block(&sources, &[], 0, 700.0, 500.0))
            .unwrap(),
        (448.0, 548.0),
        "an output that is not part of the set is followed instead of overlapped"
    );
}

#[test]
fn a_field_fills_its_row_before_starting_the_next() {
    // The source already has one derived output sitting in the first cell of its field.
    let structure = vec![
        content("source", "source-node", 0),
        content("output", "output-node", 1),
    ];
    let layouts = vec![
        content_layout("source", 0.0, 0.0, 400.0, 300.0),
        content_layout("output", 448.0, 0.0, 320.0, 220.0),
    ];
    let sources = ["source-node".to_owned()];
    assert_eq!(
        place_derived_content(&structure, &layouts, &block(&sources, &[], 1, 320.0, 220.0))
            .unwrap(),
        (816.0, 0.0),
        "a second derivation widens the field into its next column"
    );
    assert_eq!(
        place_derived_content(&structure, &layouts, &block(&sources, &[], 0, 320.0, 220.0))
            .unwrap(),
        (448.0, 268.0),
        "a single-column field continues downward"
    );
    assert_eq!(field_columns(0), 1);
    assert_eq!(field_columns(3), 2);
    assert_eq!(field_columns(8), 3);
}

#[test]
fn sequential_unanchored_insertions_wrap_into_bounded_grid() {
    let mut structure = Vec::new();
    let mut layouts = Vec::new();
    let mut positions = Vec::new();
    let (w, h) = (320.0, 220.0);

    for i in 0..16u32 {
        let (x, y) = place_new_content(&structure, &layouts, w, h).expect("grid slot");
        positions.push((x, y));
        let sid = format!("s-{i}");
        structure.push(content(&sid, &format!("n-{i}"), i));
        layouts.push(content_layout(&sid, x, y, w, h));
    }

    // First 4 sit on row 0, next 4 wrap to row 1, ..., 16 form a 4x4 grid.
    assert_eq!(positions[0], (0.0, 0.0));
    assert_eq!(positions[3], (3.0 * (w + CONTENT_GAP), 0.0));
    assert_eq!(positions[4], (0.0, h + CONTENT_GAP));
    assert_eq!(
        positions[15],
        (3.0 * (w + CONTENT_GAP), 3.0 * (h + CONTENT_GAP))
    );

    // No two placed items overlap (even with CONTENT_GAP clearance).
    for i in 0..positions.len() {
        let a = Bounds {
            left: positions[i].0,
            top: positions[i].1,
            right: positions[i].0 + w,
            bottom: positions[i].1 + h,
        };
        for j in (i + 1)..positions.len() {
            let b = Bounds {
                left: positions[j].0,
                top: positions[j].1,
                right: positions[j].0 + w,
                bottom: positions[j].1 + h,
            };
            assert!(
                !intersects_with_gap(&a, &b, CONTENT_GAP - 1e-3),
                "nodes {i} and {j} overlap: {:?} vs {:?}",
                positions[i],
                positions[j]
            );
        }
    }
}

#[test]
fn section_placement_packs_grid_and_expands_frame_without_overlap() {
    let mut snapshot = SpaceStructureSnapshot {
        structure: vec![StructureNode::Section {
            id: "sec-1".into(),
            parent_id: None,
            order: 0,
            locked: false,
            title: "Section".into(),
        }],
        layouts: vec![StructureLayout::Section {
            structure_node_id: "sec-1".into(),
            position: Point { x: 100.0, y: 200.0 },
            size: Size {
                width: 400.0,
                height: 300.0,
            },
            collapsed: false,
            appearance: None,
            auto_layout: false,
            aspect_locked: false,
        }],
        relation_styles: Vec::new(),
    };
    let empty_excl = HashSet::new();
    let (w, h) = (260.0, 184.0);
    for i in 0..6u32 {
        let (wx, wy) =
            place_in_section(&snapshot, "sec-1", w, h, &empty_excl).expect("section slot");
        let StructureLayout::Section { position, .. } = &snapshot.layouts[0] else {
            unreachable!()
        };
        let (lx, ly) = (wx - position.x, wy - position.y);
        let sid = format!("child-{i}");
        snapshot.structure.push(StructureNode::Content {
            id: sid.clone(),
            parent_id: Some("sec-1".into()),
            order: i,
            locked: false,
            node_id: format!("node-{i}"),
        });
        snapshot.layouts.push(content_layout(&sid, lx, ly, w, h));
        expand_section_frame_to_children(&mut snapshot, "sec-1").expect("expand frame");
    }

    let StructureLayout::Section { position, size, .. } = &snapshot.layouts[0] else {
        unreachable!()
    };
    assert!(
        size.width >= 4.0 * w + 5.0 * SECTION_MARGIN - 1e-6,
        "section width expanded to fit 4-column row: {}",
        size.width
    );
    assert!(
        size.height >= SECTION_TITLE_CLEARANCE + 2.0 * h + 2.0 * SECTION_MARGIN - 1e-6,
        "section height expanded to fit 2 rows: {}",
        size.height
    );
    assert_eq!((position.x, position.y), (100.0, 200.0));
}

fn content(id: &str, node_id: &str, order: u32) -> StructureNode {
    StructureNode::Content {
        id: id.into(),
        parent_id: None,
        order,
        locked: false,
        node_id: node_id.into(),
    }
}

fn content_layout(id: &str, x: f64, y: f64, width: f64, height: f64) -> StructureLayout {
    StructureLayout::Content {
        structure_node_id: id.into(),
        transform: crate::spaces::structure::LocalTransform {
            x,
            y,
            rotation: 0.0,
            scale: 1.0,
        },
        size: Size { width, height },
        sizing_mode: crate::spaces::structure::SizingMode::Content,
        appearance: None,
        file_subpath: None,
    }
}
