use std::collections::HashSet;

use crate::desktop::notifications::{
    permission_status as query_notification_permission, test_copy,
};
use crate::desktop::tasks::{
    coalescer::BatchCoalescer,
    copy::{render, sanitize_space_title},
    policy::{
        build_single_spec, classify_transition, resolve_delivery_channel, DeliveryChannel,
        TaskNotificationOutcome, TransitionOutcome, WindowAttentionState,
        SINGLE_TASK_MIN_DURATION_MS,
    },
};
use crate::foundation::desktop_notifications::DesktopNotificationPermission;
use crate::foundation::desktop_tasks::{DesktopTask, DesktopTaskCategory, DesktopTaskState};
use crate::preferences::LocalePreference;

fn sample_task(
    id: &str,
    category: DesktopTaskCategory,
    state: DesktopTaskState,
    started_at: i64,
) -> DesktopTask {
    DesktopTask {
        id: id.into(),
        state,
        progress: None,
        started_at,
        category,
        space_id: Some("space-1".into()),
        space_title: Some("Architecture v0.6".into()),
        node_id: None,
        conversation_id: None,
        batch_key: None,
    }
}

#[test]
fn agent_intervention_notifies_immediately_without_duration_delay() {
    let before = sample_task(
        "run-1",
        DesktopTaskCategory::AgentRun,
        DesktopTaskState::Running,
        1000,
    );
    let mut after = sample_task(
        "run-1",
        DesktopTaskCategory::AgentRun,
        DesktopTaskState::Attention,
        1000,
    );
    after.conversation_id = Some("conv-42".into());

    let outcome = classify_transition(Some(&before), &after);
    assert_eq!(outcome, TransitionOutcome::NotifyAttention);

    let spec = build_single_spec(&after, outcome, 1500).expect("must notify immediately");
    assert_eq!(spec.outcome, TaskNotificationOutcome::Attention);
    assert_eq!(spec.target.space_id.as_deref(), Some("space-1"));
    assert_eq!(spec.target.conversation_id.as_deref(), Some("conv-42"));
    assert!(!spec.target.open_task_center);
}

#[test]
fn short_cancelled_and_silent_infrastructure_tasks_do_not_notify() {
    let before_short = sample_task(
        "run-2",
        DesktopTaskCategory::AgentRun,
        DesktopTaskState::Running,
        1000,
    );
    let after_short = sample_task(
        "run-2",
        DesktopTaskCategory::AgentRun,
        DesktopTaskState::Succeeded,
        1000,
    );
    let outcome = classify_transition(Some(&before_short), &after_short);
    assert_eq!(outcome, TransitionOutcome::NotifySingle);
    assert!(build_single_spec(
        &after_short,
        outcome,
        1000 + SINGLE_TASK_MIN_DURATION_MS - 1
    )
    .is_none());
    assert!(build_single_spec(&after_short, outcome, 1000 + SINGLE_TASK_MIN_DURATION_MS).is_some());

    let cancelled = sample_task(
        "run-2",
        DesktopTaskCategory::AgentRun,
        DesktopTaskState::Cancelled,
        1000,
    );
    assert_eq!(
        classify_transition(Some(&before_short), &cancelled),
        TransitionOutcome::Ignore
    );

    let before_visual = sample_task(
        "job-v",
        DesktopTaskCategory::VisualAnalysis,
        DesktopTaskState::Running,
        0,
    );
    let after_visual = sample_task(
        "job-v",
        DesktopTaskCategory::VisualAnalysis,
        DesktopTaskState::Succeeded,
        0,
    );
    assert_eq!(
        classify_transition(Some(&before_visual), &after_visual),
        TransitionOutcome::Ignore
    );
}

#[test]
fn heavy_enrichment_batch_coalesces_until_drain_and_preserves_failure_counts() {
    let mut coalescer = BatchCoalescer::default();
    for idx in 0..9 {
        let mut task = sample_task(
            &format!("job-{idx}"),
            DesktopTaskCategory::DocumentParsing,
            if idx == 8 {
                DesktopTaskState::Failed
            } else {
                DesktopTaskState::Succeeded
            },
            1000 + idx * 50,
        );
        task.node_id = Some(format!("node-{idx}"));
        task.batch_key = Some("enrichment:space-1".into());
        coalescer.record(&task);
    }

    let still_active: HashSet<&str> = ["enrichment:space-1"].into_iter().collect();
    assert!(coalescer.drain_completed(&still_active, 20_000).is_empty());

    let drained = coalescer.drain_completed(&HashSet::new(), 20_000);
    assert_eq!(drained.len(), 1);
    let spec = &drained[0];
    assert_eq!(spec.outcome, TaskNotificationOutcome::BatchSummary);
    assert_eq!(spec.total_count, 9);
    assert_eq!(spec.failed_count, 1);
    assert_eq!(spec.target.space_id.as_deref(), Some("space-1"));
    assert!(spec.target.node_id.is_none());

    let rendered = render(LocalePreference::English, spec);
    assert!(rendered.body.contains('9'));
    assert!(rendered.body.contains('1'));
    assert!(rendered.body.contains("Architecture v0.6"));
}

#[test]
fn single_enrichment_file_targets_node_and_honors_duration_threshold() {
    let mut coalescer = BatchCoalescer::default();
    let mut fast = sample_task(
        "job-fast",
        DesktopTaskCategory::AudioTranscription,
        DesktopTaskState::Succeeded,
        1000,
    );
    fast.node_id = Some("node-fast".into());
    fast.batch_key = Some("enrichment:space-1".into());
    coalescer.record(&fast);
    assert!(coalescer.drain_completed(&HashSet::new(), 5_000).is_empty());

    let mut slow = sample_task(
        "job-slow",
        DesktopTaskCategory::AudioTranscription,
        DesktopTaskState::Succeeded,
        1000,
    );
    slow.node_id = Some("node-slow".into());
    slow.batch_key = Some("enrichment:space-1".into());
    coalescer.record(&slow);
    let specs = coalescer.drain_completed(&HashSet::new(), 15_000);
    assert_eq!(specs.len(), 1);
    assert_eq!(specs[0].outcome, TaskNotificationOutcome::Completed);
    assert_eq!(specs[0].target.node_id.as_deref(), Some("node-slow"));
}

#[test]
fn delivery_channel_routes_background_to_os_and_cross_space_to_in_app_alert() {
    assert_eq!(
        resolve_delivery_channel(
            WindowAttentionState::Hidden,
            Some("space-1"),
            Some("space-1")
        ),
        DeliveryChannel::OsNotification
    );
    assert_eq!(
        resolve_delivery_channel(
            WindowAttentionState::Unfocused,
            Some("space-1"),
            Some("space-1")
        ),
        DeliveryChannel::OsNotification
    );
    assert_eq!(
        resolve_delivery_channel(
            WindowAttentionState::Focused,
            Some("space-1"),
            Some("space-1")
        ),
        DeliveryChannel::Suppress
    );
    assert_eq!(
        resolve_delivery_channel(
            WindowAttentionState::Focused,
            Some("space-1"),
            Some("space-2")
        ),
        DeliveryChannel::InAppAlert
    );
    assert_eq!(
        resolve_delivery_channel(WindowAttentionState::Focused, Some("space-1"), None),
        DeliveryChannel::Suppress
    );
}

#[test]
fn copy_sanitizes_space_titles_and_renders_all_locales() {
    assert_eq!(
        sanitize_space_title(Some("  Architecture\n\tv0.6  ")),
        Some("Architecture v0.6".into())
    );
    assert_eq!(sanitize_space_title(Some("   \n\t  ")), None);
    let long = "a".repeat(80);
    let sanitized = sanitize_space_title(Some(&long)).unwrap();
    assert_eq!(sanitized.chars().count(), 60);
    assert!(sanitized.ends_with('…'));

    let all_locales = [
        LocalePreference::English,
        LocalePreference::SimplifiedChinese,
        LocalePreference::TraditionalChinese,
        LocalePreference::Japanese,
        LocalePreference::Korean,
        LocalePreference::French,
        LocalePreference::German,
        LocalePreference::Spanish,
        LocalePreference::BrazilianPortuguese,
        LocalePreference::Italian,
        LocalePreference::Russian,
    ];
    for locale in all_locales {
        let (title, body) = test_copy::for_locale(locale);
        assert!(!title.is_empty());
        assert!(!body.is_empty());
    }
}

#[cfg(target_os = "macos")]
#[test]
fn macos_bundle_path_guard_distinguishes_app_bundles_from_dev_binaries() {
    use std::path::Path;

    use crate::desktop::notifications::macos::is_app_bundle_exe_path;

    assert!(is_app_bundle_exe_path(Path::new(
        "/Applications/Knovum.app/Contents/MacOS/knovum"
    )));
    assert!(!is_app_bundle_exe_path(Path::new(
        "/Users/dev/knovum/src-tauri/target/debug/knovum"
    )));
    assert!(!is_app_bundle_exe_path(Path::new("/usr/local/bin/knovum")));
}

#[test]
fn permission_status_reports_expected_state_for_test_binary() {
    let status = query_notification_permission("com.zand.knovum");
    #[cfg(target_os = "macos")]
    assert_eq!(status, DesktopNotificationPermission::Unsupported);
    #[cfg(not(target_os = "macos"))]
    assert!(matches!(
        status,
        DesktopNotificationPermission::Granted
            | DesktopNotificationPermission::Denied
            | DesktopNotificationPermission::Unsupported
    ));
}
