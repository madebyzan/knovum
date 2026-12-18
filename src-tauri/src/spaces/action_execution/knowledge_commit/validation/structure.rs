use std::collections::HashSet;

use super::super::contracts::KnowledgeChange;
use crate::{
    documents::locator,
    spaces::knowledge::{grounding, provenance, relations, validation},
};

const MAX_CHANGE_SET_OPERATIONS: usize = 512;

pub(crate) fn validate_structure(operations: &[KnowledgeChange]) -> Result<(), String> {
    if operations.is_empty() {
        return Err("Knowledge Change Set must contain at least one operation".into());
    }
    if operations.len() > MAX_CHANGE_SET_OPERATIONS {
        return Err(format!(
            "Knowledge Change Set exceeds the maximum of {} operations",
            MAX_CHANGE_SET_OPERATIONS
        ));
    }
    let mut temp_ids = HashSet::new();
    for operation in operations {
        validate_operation(operation, &mut temp_ids)?;
    }
    Ok(())
}

fn validate_operation(
    operation: &KnowledgeChange,
    temp_ids: &mut HashSet<String>,
) -> Result<(), String> {
    match operation {
        KnowledgeChange::CreateObject {
            temp_id,
            title,
            status,
            position,
            ..
        } => {
            validate_temp_id(temp_ids, temp_id)?;
            if title.trim().is_empty() {
                return Err("Knowledge Change Set object title is required".into());
            }
            validation::validate_object_status(status)?;
            if position
                .as_ref()
                .is_some_and(|value| !value.x.is_finite() || !value.y.is_finite())
            {
                return Err("Knowledge Change Set object position must be finite".into());
            }
        }
        KnowledgeChange::UpdateObject { status, .. } => {
            if let Some(status) = status {
                validation::validate_object_status(status)?;
            }
        }
        KnowledgeChange::CreateRelation {
            temp_id,
            kind,
            rationale,
            confidence,
            ..
        } => {
            validate_temp_id(temp_ids, temp_id)?;
            relations::validate_kind(kind)?;
            relations::validate_rationale(rationale)?;
            relations::validate_confidence(*confidence)?;
        }
        KnowledgeChange::UpdateRelation {
            relation_id,
            status,
            rationale,
            confidence,
        } => {
            if relation_id.trim().is_empty() {
                return Err("Knowledge Change Set relation ID is required".into());
            }
            if status.is_none() && rationale.is_none() && confidence.is_none() {
                return Err(
                    "Knowledge Change Set update-relation requires at least one field".into(),
                );
            }
            if let Some(status) = status {
                relations::validate_current_status(status)?;
            }
            if let Some(rationale) = rationale {
                relations::validate_rationale(rationale)?;
            }
            relations::validate_confidence(*confidence)?;
        }
        KnowledgeChange::AddProvenance {
            target_kind,
            source_revision,
            locator: value,
            quote,
            ..
        } => {
            provenance::validation::validate_target_kind(target_kind)?;
            if source_revision.trim().is_empty() {
                return Err("Knowledge Change Set provenance source revision is required".into());
            }
            locator::validate(value, Some(source_revision))?;
            provenance::validation::validate_quote(quote)?;
        }
        KnowledgeChange::AddCitedProvenance {
            target_kind,
            cite_id,
            ..
        } => {
            provenance::validation::validate_target_kind(target_kind)?;
            grounding::resolve_run_citation_id_syntax(cite_id)?;
        }
    }
    Ok(())
}

fn validate_temp_id(temp_ids: &mut HashSet<String>, temp_id: &str) -> Result<(), String> {
    if temp_id.trim().is_empty() {
        return Err("Knowledge Change Set operation temp ID is required".into());
    }
    if !temp_ids.insert(temp_id.to_owned()) {
        return Err("Knowledge Change Set operation temp ID must be unique".into());
    }
    Ok(())
}
