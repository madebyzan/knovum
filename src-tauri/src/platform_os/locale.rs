use std::sync::Mutex;

use tauri::{AppHandle, Manager, Runtime};

use crate::preferences::LocalePreference;

struct ActiveLocale(Mutex<LocalePreference>);

impl Default for ActiveLocale {
    fn default() -> Self {
        Self(Mutex::new(LocalePreference::English))
    }
}

pub(crate) fn install<R: Runtime>(app: &AppHandle<R>) {
    app.manage(ActiveLocale::default());
}

pub(crate) fn set_locale<R: Runtime>(
    app: &AppHandle<R>,
    locale: LocalePreference,
) -> Result<(), String> {
    *app.state::<ActiveLocale>()
        .0
        .lock()
        .map_err(|_| "Desktop task language is unavailable")? = locale;
    Ok(())
}

pub(crate) fn current_locale<R: Runtime>(app: &AppHandle<R>) -> LocalePreference {
    app.try_state::<ActiveLocale>()
        .and_then(|state| state.0.lock().ok().map(|guard| *guard))
        .unwrap_or(LocalePreference::System)
}
