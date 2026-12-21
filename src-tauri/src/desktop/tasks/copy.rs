use super::policy::NotificationSpec;
use super::templates::{self, Templates};
use crate::foundation::desktop_tasks::{DesktopTaskCategory, DesktopTaskNotificationKind};
use crate::preferences::LocalePreference;

const MAX_SPACE_TITLE_CHARS: usize = 60;

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct RenderedNotification {
    pub title: String,
    pub body: String,
}

pub(crate) fn sanitize_space_title(raw: Option<&str>) -> Option<String> {
    let cleaned: String = raw?
        .chars()
        .map(|ch| if ch.is_control() { ' ' } else { ch })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if cleaned.is_empty() {
        return None;
    }
    let count = cleaned.chars().count();
    if count <= MAX_SPACE_TITLE_CHARS {
        return Some(cleaned);
    }
    let truncated: String = cleaned.chars().take(MAX_SPACE_TITLE_CHARS - 1).collect();
    Some(format!("{}…", truncated.trim_end()))
}

pub(crate) fn render(locale: LocalePreference, spec: &NotificationSpec) -> RenderedNotification {
    let t = templates::for_locale(locale);
    let category = category_label(t, spec.category);
    let space = sanitize_space_title(spec.space_title.as_deref());

    match spec.kind {
        DesktopTaskNotificationKind::Attention => RenderedNotification {
            title: t.attention_title.to_owned(),
            body: match space {
                Some(name) => t.attention_body_in.replace("{space}", &name),
                None => t.attention_body.to_owned(),
            },
        },
        DesktopTaskNotificationKind::Completed => RenderedNotification {
            title: category.to_owned(),
            body: match space {
                Some(name) => t
                    .completed_in
                    .replace("{category}", category)
                    .replace("{space}", &name),
                None => t.completed.replace("{category}", category),
            },
        },
        DesktopTaskNotificationKind::Failed => RenderedNotification {
            title: category.to_owned(),
            body: match space {
                Some(name) => t
                    .failed_in
                    .replace("{category}", category)
                    .replace("{space}", &name),
                None => t.failed.replace("{category}", category),
            },
        },
        DesktopTaskNotificationKind::BatchSummary => {
            let total = spec.total_count.to_string();
            let failed = spec.failed_count.to_string();
            let body = if spec.failed_count > 0 {
                match space {
                    Some(name) => t
                        .batch_mixed_in
                        .replace("{total}", &total)
                        .replace("{failed}", &failed)
                        .replace("{space}", &name),
                    None => t
                        .batch_mixed
                        .replace("{total}", &total)
                        .replace("{failed}", &failed),
                }
            } else {
                match space {
                    Some(name) => t
                        .batch_done_in
                        .replace("{total}", &total)
                        .replace("{space}", &name),
                    None => t.batch_done.replace("{total}", &total),
                }
            };
            RenderedNotification {
                title: t.app_name.to_owned(),
                body,
            }
        }
    }
}

pub(crate) fn render_test(locale: LocalePreference) -> RenderedNotification {
    let t = templates::for_locale(locale);
    RenderedNotification {
        title: t.test_title.to_owned(),
        body: t.test_body.to_owned(),
    }
}

fn category_label(t: &'static Templates, category: DesktopTaskCategory) -> &'static str {
    match category {
        DesktopTaskCategory::AgentRun => t.agent_run,
        DesktopTaskCategory::AudioTranscription => t.audio_transcription,
        DesktopTaskCategory::DocumentParsing => t.document_parsing,
        DesktopTaskCategory::TextRecognition => t.text_recognition,
        DesktopTaskCategory::ModelDownload => t.model_download,
        DesktopTaskCategory::DataMaintenance => t.data_maintenance,
        DesktopTaskCategory::VisualAnalysis | DesktopTaskCategory::BackgroundTask => {
            t.background_task
        }
    }
}
