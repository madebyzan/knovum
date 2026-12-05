mod reconciliation;

pub(super) use reconciliation::reconcile;

#[derive(Clone, Copy, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReconciliationDecision {
    Retry,
    Fail,
}
