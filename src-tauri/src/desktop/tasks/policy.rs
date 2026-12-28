use crate::foundation::desktop_notifications::{
    DesktopNotificationKind, DesktopNotificationTarget,
};
use crate::foundation::desktop_tasks::{DesktopTask, DesktopTaskCategory, DesktopTaskState};

/// Minimum wall-clock duration before a single settled task justifies interrupting the user.
pub(crate) const SINGLE_TASK_MIN_DURATION_MS: i64 = 10_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum TaskNotificationOutcome {
    Completed,
    Failed,
    Attention,
    BatchSummary,
}

impl TaskNotificationOutcome {
    pub(crate) fn alert_kind(self, failed_count: usize) -> DesktopNotificationKind {
        match self {
            Self::Completed => DesktopNotificationKind::Success,
            Self::Failed => DesktopNotificationKind::Error,
            Self::Attention => DesktopNotificationKind::Warning,
            Self::BatchSummary if failed_count > 0 => DesktopNotificationKind::Warning,
            Self::BatchSummary => DesktopNotificationKind::Success,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum TransitionOutcome {
    Ignore,
    NotifyAttention,
    NotifySingle,
    AccumulateBatch,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum DeliveryChannel {
    Suppress,
    OsNotification,
    InAppAlert,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct NotificationSpec {
    pub outcome: TaskNotificationOutcome,
    pub category: DesktopTaskCategory,
    pub space_id: Option<String>,
    pub space_title: Option<String>,
    pub total_count: usize,
    pub failed_count: usize,
    pub target: DesktopNotificationTarget,
}

pub(crate) fn should_notify_category(category: DesktopTaskCategory) -> bool {
    !matches!(category, DesktopTaskCategory::VisualAnalysis)
}

pub(crate) fn is_coalesced_category(category: DesktopTaskCategory) -> bool {
    matches!(
        category,
        DesktopTaskCategory::AudioTranscription
            | DesktopTaskCategory::DocumentParsing
            | DesktopTaskCategory::TextRecognition
    )
}

pub(crate) fn classify_transition(
    previous: Option<&DesktopTask>,
    current: &DesktopTask,
) -> TransitionOutcome {
    let Some(before) = previous else {
        return TransitionOutcome::Ignore;
    };
    if current.state == DesktopTaskState::Cancelled || !should_notify_category(current.category) {
        return TransitionOutcome::Ignore;
    }

    // Blocking agent interventions are highest priority and bypass the duration threshold.
    if current.category == DesktopTaskCategory::AgentRun
        && matches!(
            before.state,
            DesktopTaskState::Queued | DesktopTaskState::Running
        )
        && current.state == DesktopTaskState::Attention
    {
        return TransitionOutcome::NotifyAttention;
    }

    if before.state.active()
        && matches!(
            current.state,
            DesktopTaskState::Succeeded | DesktopTaskState::Failed
        )
    {
        if is_coalesced_category(current.category) && current.batch_key.is_some() {
            return TransitionOutcome::AccumulateBatch;
        }
        return TransitionOutcome::NotifySingle;
    }

    TransitionOutcome::Ignore
}

pub(crate) fn build_single_spec(
    task: &DesktopTask,
    transition: TransitionOutcome,
    now_ms: i64,
) -> Option<NotificationSpec> {
    let outcome = match transition {
        TransitionOutcome::NotifyAttention => TaskNotificationOutcome::Attention,
        TransitionOutcome::NotifySingle => {
            if now_ms.saturating_sub(task.started_at) < SINGLE_TASK_MIN_DURATION_MS {
                return None;
            }
            if task.state == DesktopTaskState::Failed {
                TaskNotificationOutcome::Failed
            } else {
                TaskNotificationOutcome::Completed
            }
        }
        TransitionOutcome::Ignore | TransitionOutcome::AccumulateBatch => return None,
    };

    let open_task_center =
        task.space_id.is_none() && task.node_id.is_none() && task.conversation_id.is_none();

    Some(NotificationSpec {
        outcome,
        category: task.category,
        space_id: task.space_id.clone(),
        space_title: task.space_title.clone(),
        total_count: 1,
        failed_count: usize::from(outcome == TaskNotificationOutcome::Failed),
        target: DesktopNotificationTarget {
            space_id: task.space_id.clone(),
            node_id: task.node_id.clone(),
            conversation_id: task.conversation_id.clone(),
            open_task_center,
        },
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct WindowFocusState {
    pub(crate) visible: bool,
    pub(crate) focused: bool,
}

pub(crate) fn resolve_delivery_channel(
    window: WindowFocusState,
    active_space_id: Option<&str>,
    task_space_id: Option<&str>,
) -> DeliveryChannel {
    if !window.visible || !window.focused {
        return DeliveryChannel::OsNotification;
    }
    if let Some(space_id) = task_space_id {
        if active_space_id != Some(space_id) {
            return DeliveryChannel::InAppAlert;
        }
    }
    DeliveryChannel::Suppress
}
