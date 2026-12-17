use std::sync::{Mutex, PoisonError};

use crate::desktop::frontmost_app::FrontmostApp;

#[derive(Default)]
struct QuickCaptureSessionState {
    source_app: Option<FrontmostApp>,
    blur_guarded: bool,
}

pub(crate) struct QuickCaptureState {
    session: Mutex<QuickCaptureSessionState>,
}

impl QuickCaptureState {
    pub(crate) fn new() -> Self {
        Self {
            session: Mutex::new(QuickCaptureSessionState::default()),
        }
    }

    pub(crate) fn set_source_app(&self, app: Option<FrontmostApp>) {
        let mut guard = self.session.lock().unwrap_or_else(PoisonError::into_inner);
        guard.source_app = app;
        guard.blur_guarded = false;
    }

    pub(crate) fn source_app_name(&self) -> Option<String> {
        let guard = self.session.lock().unwrap_or_else(PoisonError::into_inner);
        guard
            .source_app
            .as_ref()
            .map(|item| item.display_name().to_string())
    }

    pub(crate) fn take_source_app(&self) -> Option<FrontmostApp> {
        let mut guard = self.session.lock().unwrap_or_else(PoisonError::into_inner);
        guard.blur_guarded = false;
        guard.source_app.take()
    }

    pub(crate) fn set_blur_guarded(&self, active: bool) {
        let mut guard = self.session.lock().unwrap_or_else(PoisonError::into_inner);
        guard.blur_guarded = active;
    }

    pub(crate) fn is_blur_guarded(&self) -> bool {
        self.session
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .blur_guarded
    }
}
