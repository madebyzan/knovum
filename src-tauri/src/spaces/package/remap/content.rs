use super::{array_mut, object, string, IdMaps};
use serde_json::{json, Value};

pub(super) fn remap(value: &mut Value, maps: &mut IdMaps, types: &[Value]) -> Result<(), String> {
    for row in array_mut(value, "nodes")? {
        let data = &mut row["data"];
        // Markdown asset destinations are rewritten during export and import. The imported
        // text receives a new canonical revision below; the packaged revision still anchors
        // the source citations until knowledge::remap rebases them.
        let packaged_markdown = data["kind"] == "markdown"
            && data["text"]
                .as_str()
                .is_some_and(|text| text.contains(crate::spaces::assets::PACKAGE_ASSET_PREFIX));
        if !packaged_markdown {
            crate::spaces::knowledge::revision::validate_declared(data)?;
        } else if data["knowledgeRevision"].as_str().is_none_or(|revision| {
            revision.strip_prefix("node1:").is_none_or(|digest| {
                digest.len() != 16 || !digest.bytes().all(|b| b.is_ascii_hexdigit())
            })
        }) {
            return Err("Package Markdown node requires a Knowledge revision".into());
        }
        normalize_legacy_node_fields(data);
        crate::spaces::assets::rewrite_node_asset_paths(data, |path| maps.asset(path))?;
        match data["kind"].as_str() {
            Some("object") => {
                let source = string(data, "objectTypeId")?.to_owned();
                data["objectTypeId"] = json!(maps.type_id(&source)?);
                if !source.starts_with("system:") {
                    let definition = types
                        .iter()
                        .find(|v| v["id"] == source)
                        .ok_or("Unknown object type")?;
                    for field in super::array(definition, "fields")? {
                        if field["kind"] == "node-ref" {
                            let key = string(field, "key")?;
                            if let Some(id) = data["properties"][key].as_str() {
                                data["properties"][key] = json!(maps.id("nodes", id)?);
                            }
                        }
                    }
                }
            }
            Some("portal") if data["targetSpaceId"].as_str() == Some(&maps.source_space) => {
                data["targetSpaceId"] = json!(maps.target_space);
                for (field, collection) in [
                    ("targetSceneId", "scenes"),
                    ("targetNodeId", "nodes"),
                    ("targetStructureNodeId", "structureNodes"),
                ] {
                    maps.optional(data, field, collection)?;
                }
            }
            Some("credential") => {
                data["credentialConfigured"] = json!(false);
            }
            Some("markdown" | "note") => {
                if let Some(tiptap) = data.get_mut("tiptapContent") {
                    remap_tiptap_wikilinks(tiptap, maps)?;
                }
            }
            _ => {}
        }
        crate::spaces::knowledge::revision::apply(data)?;
    }
    for row in array_mut(value, "structureNodes")? {
        maps.optional(row, "parentId", "structureNodes")?;
        if row["kind"] == "content" {
            maps.field(row, "nodeId", "nodes")?;
        }
    }
    for row in array_mut(value, "layouts")? {
        maps.field(row, "structureNodeId", "structureNodes")?;
        if let Some(path) = row["appearance"]["background"].as_str() {
            row["appearance"]["background"] = json!(maps.asset(path)?);
        }
    }
    for row in array_mut(value, "relationStyles")? {
        maps.field(row, "relationId", "relations")?;
    }
    for row in array_mut(value, "scenes")? {
        object(row)?.remove("thumbnailPath");
        for id in row["focusStructureNodeIds"]
            .as_array_mut()
            .ok_or("Saved View focus must be an array")?
        {
            let source = id.as_str().ok_or("Saved View focus identity is invalid")?;
            let ids = maps
                .id_map_by_collection
                .get_mut("structureNodes")
                .ok_or("Missing structure identity map")?;
            // A detached navigation target stays detached, with a fresh identity in the imported Space.
            *id = json!(ids
                .entry(source.into())
                .or_insert_with(|| uuid::Uuid::new_v4().to_string()));
        }
        if let Some(ids) = row
            .get_mut("queryFilter")
            .and_then(|v| v.get_mut("objectTypeIds"))
            .and_then(Value::as_array_mut)
        {
            for id in ids {
                *id = json!(maps.type_id(id.as_str().ok_or("Invalid query type identity")?)?);
            }
        }
    }
    for row in array_mut(value, "relations")? {
        maps.field(row, "sourceId", "nodes")?;
        maps.field(row, "targetId", "nodes")?;
    }
    Ok(())
}

fn remap_tiptap_wikilinks(node: &mut Value, maps: &IdMaps) -> Result<(), String> {
    if node.get("type").and_then(Value::as_str) == Some("wikiLink") {
        if let Some(attrs) = node.get_mut("attrs").and_then(Value::as_object_mut) {
            if let Some(current) = attrs.get("targetNodeId").and_then(Value::as_str) {
                match maps.id("nodes", current) {
                    Ok(mapped) => {
                        attrs.insert("targetNodeId".into(), json!(mapped));
                    }
                    Err(_) => {
                        attrs.insert("targetNodeId".into(), Value::Null);
                    }
                }
            }
        }
    }
    if let Some(children) = node.get_mut("content").and_then(Value::as_array_mut) {
        for child in children {
            remap_tiptap_wikilinks(child, maps)?;
        }
    }
    Ok(())
}

fn normalize_legacy_node_fields(data: &mut Value) {
    let Some(object) = data.as_object_mut() else {
        return;
    };
    let kind = object
        .get("kind")
        .and_then(Value::as_str)
        .map(str::to_owned);
    if matches!(
        kind.as_deref(),
        Some("image" | "video" | "audio" | "file" | "code")
    ) {
        if let Some(legacy_size) = object.remove("size") {
            if legacy_size.is_number()
                && !object
                    .get("sizeBytes")
                    .is_some_and(|value| !value.is_null())
            {
                object.insert("sizeBytes".to_owned(), legacy_size);
            }
        }
    }
    if kind.as_deref() == Some("file") {
        if let Some(entries) = object.get_mut("entries").and_then(Value::as_array_mut) {
            for entry in entries {
                if let Some(entry_obj) = entry.as_object_mut() {
                    if let Some(legacy_size) = entry_obj.remove("size") {
                        if legacy_size.is_number()
                            && !entry_obj
                                .get("sizeBytes")
                                .is_some_and(|value| !value.is_null())
                        {
                            entry_obj.insert("sizeBytes".to_owned(), legacy_size);
                        }
                    }
                }
            }
        }
    }
    if kind.as_deref() == Some("video") {
        if let Some(text_track) = object
            .get_mut("videoEditProject")
            .and_then(|v| v.get_mut("textTrack"))
            .and_then(Value::as_object_mut)
        {
            if let Some(legacy_items) = text_track.remove("items") {
                let has_non_empty_overlays = text_track
                    .get("overlays")
                    .and_then(Value::as_array)
                    .is_some_and(|overlays| !overlays.is_empty());
                if !has_non_empty_overlays {
                    if legacy_items.is_array() {
                        text_track.insert("overlays".to_owned(), legacy_items);
                    } else if !text_track.get("overlays").is_some_and(Value::is_array) {
                        text_track.insert("overlays".to_owned(), Value::Array(Vec::new()));
                    }
                }
            }
            if let Some(overlays) = text_track.get_mut("overlays").and_then(Value::as_array_mut) {
                for overlay in overlays {
                    if let Some(style) = overlay.get_mut("style").and_then(Value::as_object_mut) {
                        if let Some(legacy_size) = style.remove("size") {
                            if legacy_size.is_number()
                                && !style
                                    .get("fontSizePx")
                                    .is_some_and(|value| !value.is_null())
                            {
                                style.insert("fontSizePx".to_owned(), legacy_size);
                            }
                        }
                    }
                }
            }
        }
    }
}

#[cfg(test)]
#[path = "tests/content.rs"]
mod tests;
