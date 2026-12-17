use std::collections::HashMap;

use sqlx::{Row, SqliteConnection};

use crate::spaces::db;

#[derive(Clone, Debug, Default)]
pub(crate) struct NodeStructureMembership {
    pub(crate) section_id: Option<String>,
    pub(crate) group_id: Option<String>,
    pub(crate) locked: bool,
}

struct LightStructureRow {
    id: String,
    kind: String,
    node_id: Option<String>,
    parent_id: Option<String>,
    locked: bool,
}

pub(crate) struct SectionMembershipProjection {
    pub(crate) membership: HashMap<String, NodeStructureMembership>,
    pub(crate) section_node_ids: Option<Vec<String>>,
}

/// Loads `section_id`, `group_id`, and effective `locked` (own OR any locked ancestor) for every
/// active content node in `space_id`, and when `section_filter` is `Some(sec_id)`, validates the
/// Section and returns its descendant domain node IDs in the same single scan.
pub(crate) async fn load_section_membership_projection(
    connection: &mut SqliteConnection,
    space_id: &str,
    section_filter: Option<&str>,
) -> Result<SectionMembershipProjection, String> {
    let rows = load_light_rows(connection, space_id).await?;
    if let Some(section_id) = section_filter {
        let is_section = rows
            .iter()
            .any(|row| row.id == section_id && row.kind == "section");
        if !is_section {
            return Err(format!(
                "section-unavailable: Section {section_id} was not found in this Space"
            ));
        }
    }
    let by_id: HashMap<&str, &LightStructureRow> =
        rows.iter().map(|row| (row.id.as_str(), row)).collect();
    let mut membership = HashMap::new();
    let mut section_nodes = section_filter.map(|_| Vec::new());
    for row in &rows {
        if row.kind != "content" {
            continue;
        }
        let Some(node_id) = row.node_id.as_ref() else {
            continue;
        };
        let (section_id, group_id, ancestor_locked) =
            resolve_ancestors(&by_id, row.parent_id.as_deref());
        if let (Some(expected), Some(list)) = (section_filter, section_nodes.as_mut()) {
            if section_id.as_deref() == Some(expected) {
                list.push(node_id.clone());
            }
        }
        membership.insert(
            node_id.clone(),
            NodeStructureMembership {
                section_id,
                group_id,
                locked: row.locked || ancestor_locked,
            },
        );
    }
    Ok(SectionMembershipProjection {
        membership,
        section_node_ids: section_nodes,
    })
}

/// Loads `section_id`, `group_id`, and effective `locked` (own OR locked ancestor) for a single
/// content node using a targeted recursive CTE along its ancestor chain instead of scanning the Space.
pub(crate) async fn load_single_node_membership(
    connection: &mut SqliteConnection,
    space_id: &str,
    node_id: &str,
) -> Result<NodeStructureMembership, String> {
    let rows = sqlx::query(
        "WITH RECURSIVE chain(id, kind, parent_id, locked, depth) AS ( \
           SELECT id, kind, parent_id, locked, 0 FROM spaces_structure_nodes \
           WHERE space_id=$1 AND kind='content' AND node_id=$2 AND deleted_at IS NULL \
           UNION ALL \
           SELECT p.id, p.kind, p.parent_id, p.locked, c.depth + 1 \
           FROM spaces_structure_nodes p \
           JOIN chain c ON p.id = c.parent_id \
           WHERE p.space_id=$1 AND p.deleted_at IS NULL AND c.depth < 64 \
         ) \
         SELECT id, kind, locked, depth FROM chain ORDER BY depth ASC",
    )
    .bind(space_id)
    .bind(node_id)
    .fetch_all(&mut *connection)
    .await
    .map_err(db::sql_error)?;

    let mut membership = NodeStructureMembership::default();
    for row in rows {
        let id: String = row.try_get("id").map_err(db::sql_error)?;
        let kind: String = row.try_get("kind").map_err(db::sql_error)?;
        let locked = row.try_get::<i64, _>("locked").map_err(db::sql_error)? != 0;
        let depth: i64 = row.try_get("depth").map_err(db::sql_error)?;
        if locked {
            membership.locked = true;
        }
        if depth > 0 {
            if kind == "group" && membership.group_id.is_none() {
                membership.group_id = Some(id);
            } else if kind == "section" && membership.section_id.is_none() {
                membership.section_id = Some(id);
            }
        }
    }
    Ok(membership)
}

/// Validates that `section_id` is an active Section in `space_id` and returns all active
/// non-system content node IDs contained within it (directly or inside nested Groups).
pub(crate) async fn section_descendant_node_ids(
    connection: &mut SqliteConnection,
    space_id: &str,
    section_id: &str,
) -> Result<Vec<String>, String> {
    let projection =
        load_section_membership_projection(connection, space_id, Some(section_id)).await?;
    Ok(projection.section_node_ids.unwrap_or_default())
}

async fn load_light_rows(
    connection: &mut SqliteConnection,
    space_id: &str,
) -> Result<Vec<LightStructureRow>, String> {
    let rows = sqlx::query(
        "SELECT id,kind,node_id,parent_id,locked FROM spaces_structure_nodes \
         WHERE space_id=$1 AND deleted_at IS NULL",
    )
    .bind(space_id)
    .fetch_all(&mut *connection)
    .await
    .map_err(db::sql_error)?;
    rows.into_iter()
        .map(|row| {
            Ok(LightStructureRow {
                id: row.try_get("id").map_err(db::sql_error)?,
                kind: row.try_get("kind").map_err(db::sql_error)?,
                node_id: row.try_get("node_id").map_err(db::sql_error)?,
                parent_id: row.try_get("parent_id").map_err(db::sql_error)?,
                locked: row.try_get::<i64, _>("locked").map_err(db::sql_error)? != 0,
            })
        })
        .collect()
}

fn resolve_ancestors<'a>(
    by_id: &HashMap<&str, &'a LightStructureRow>,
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
        if parent.locked {
            ancestor_locked = true;
        }
        if parent.kind == "group" && group_id.is_none() {
            group_id = Some(parent.id.clone());
        } else if parent.kind == "section" {
            section_id = Some(parent.id.clone());
            break;
        }
        parent_id = parent.parent_id.as_deref();
    }
    (section_id, group_id, ancestor_locked)
}
