pub(crate) mod action;
pub(crate) use crate::spaces::knowledge::contracts::change as contracts;
mod executor;
mod mutations;
mod validation;

use serde_json::Value;
use sqlx::{Sqlite, Transaction};

use crate::foundation::app_error::AppError;
use crate::spaces::knowledge::events::EventActor;

pub(crate) use contracts::KnowledgeChange;
pub(crate) use validation::{validate_references, validate_structure};

pub async fn apply(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    run_id: Option<&str>,
    actor: EventActor<'_>,
    operations: Vec<KnowledgeChange>,
    now: i64,
) -> Result<Value, AppError> {
    validate_structure(&operations)?;
    crate::spaces::knowledge::events::validation::validate_actor_kind(actor.kind())?;
    executor::execute(tx, space_id, run_id, actor, &operations, now).await
}
