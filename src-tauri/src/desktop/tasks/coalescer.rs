use std::collections::{HashMap, HashSet};

use super::policy::{NotificationSpec, TaskNotificationOutcome, SINGLE_TASK_MIN_DURATION_MS};
use crate::foundation::desktop_notifications::DesktopNotificationTarget;
use crate::foundation::desktop_tasks::{DesktopTask, DesktopTaskCategory, DesktopTaskState};

#[derive(Debug)]
struct PendingBatch {
    category: DesktopTaskCategory,
    mixed_categories: bool,
    space_id: Option<String>,
    space_title: Option<String>,
    single_node_id: Option<String>,
    earliest_started_at: i64,
    succeeded: usize,
    failed: usize,
}

#[derive(Default)]
pub(crate) struct BatchCoalescer {
    pending: HashMap<String, PendingBatch>,
}

impl BatchCoalescer {
    pub(crate) fn record(&mut self, task: &DesktopTask) {
        let Some(key) = task.batch_key.as_deref() else {
            return;
        };
        let is_failed = task.state == DesktopTaskState::Failed;
        match self.pending.get_mut(key) {
            Some(batch) => {
                if batch.category != task.category {
                    batch.mixed_categories = true;
                }
                batch.earliest_started_at = batch.earliest_started_at.min(task.started_at);
                batch.single_node_id = None;
                if batch.space_title.is_none() && task.space_title.is_some() {
                    batch.space_title = task.space_title.clone();
                }
                if is_failed {
                    batch.failed += 1;
                } else {
                    batch.succeeded += 1;
                }
            }
            None => {
                self.pending.insert(
                    key.to_owned(),
                    PendingBatch {
                        category: task.category,
                        mixed_categories: false,
                        space_id: task.space_id.clone(),
                        space_title: task.space_title.clone(),
                        single_node_id: task.node_id.clone(),
                        earliest_started_at: task.started_at,
                        succeeded: usize::from(!is_failed),
                        failed: usize::from(is_failed),
                    },
                );
            }
        }
    }

    pub(crate) fn drain_completed(
        &mut self,
        active_batch_keys: &HashSet<&str>,
        now_ms: i64,
    ) -> Vec<NotificationSpec> {
        let finished_keys: Vec<String> = self
            .pending
            .keys()
            .filter(|key| !active_batch_keys.contains(key.as_str()))
            .cloned()
            .collect();

        let mut specs = Vec::new();
        for key in finished_keys {
            let Some(batch) = self.pending.remove(&key) else {
                continue;
            };
            let total = batch.succeeded + batch.failed;
            if total == 0 {
                continue;
            }
            if total == 1 {
                if now_ms.saturating_sub(batch.earliest_started_at) < SINGLE_TASK_MIN_DURATION_MS {
                    continue;
                }
                let outcome = if batch.failed > 0 {
                    TaskNotificationOutcome::Failed
                } else {
                    TaskNotificationOutcome::Completed
                };
                let open_task_center = batch.space_id.is_none() && batch.single_node_id.is_none();
                specs.push(NotificationSpec {
                    outcome,
                    category: batch.category,
                    space_id: batch.space_id.clone(),
                    space_title: batch.space_title,
                    total_count: 1,
                    failed_count: batch.failed,
                    target: DesktopNotificationTarget {
                        space_id: batch.space_id,
                        node_id: batch.single_node_id,
                        conversation_id: None,
                        open_task_center,
                    },
                });
            } else {
                let category = if batch.mixed_categories {
                    DesktopTaskCategory::BackgroundTask
                } else {
                    batch.category
                };
                let open_task_center = batch.space_id.is_none();
                specs.push(NotificationSpec {
                    outcome: TaskNotificationOutcome::BatchSummary,
                    category,
                    space_id: batch.space_id.clone(),
                    space_title: batch.space_title,
                    total_count: total,
                    failed_count: batch.failed,
                    target: DesktopNotificationTarget {
                        space_id: batch.space_id,
                        node_id: None,
                        conversation_id: None,
                        open_task_center,
                    },
                });
            }
        }
        specs
    }

    pub(crate) fn clear(&mut self) {
        self.pending.clear();
    }
}
