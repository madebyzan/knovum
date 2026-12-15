use std::sync::{Mutex, PoisonError};

use serde::Deserialize;
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Runtime,
};

use super::{
    locale::labels,
    quick_capture::{self, QuickCaptureNavigatePayload},
};
use crate::preferences::LocalePreference;

const TRAY_ID: &str = "knovum-main-tray";
const RECENT_SPACE_PREFIX: &str = "recent-space:";
const MAX_RECENT_SPACES: usize = 3;

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TrayRecentSpace {
    pub space_id: String,
    pub title: String,
}

struct TrayState {
    locale: LocalePreference,
    recent_spaces: Vec<TrayRecentSpace>,
}

static TRAY_STATE: std::sync::LazyLock<Mutex<TrayState>> = std::sync::LazyLock::new(|| {
    Mutex::new(TrayState {
        locale: LocalePreference::English,
        recent_spaces: Vec::new(),
    })
});

fn build_menu<R: Runtime>(
    app: &AppHandle<R>,
    locale: LocalePreference,
    recent_spaces: &[TrayRecentSpace],
) -> tauri::Result<Menu<R>> {
    let labels = labels(locale).map_err(std::io::Error::other)?.tray;
    let quick_capture_item = MenuItem::with_id(
        app,
        "quick-capture",
        labels.quick_capture,
        true,
        None::<&str>,
    )?;
    let open_inbox = MenuItem::with_id(app, "open-inbox", labels.open_inbox, true, None::<&str>)?;
    let sep_top = PredefinedMenuItem::separator(app)?;
    let show = MenuItem::with_id(app, "show", labels.show, true, None::<&str>)?;
    let sep_bottom = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", labels.quit, true, None::<&str>)?;

    let menu = Menu::new(app)?;
    menu.append(&quick_capture_item)?;
    menu.append(&open_inbox)?;
    if !recent_spaces.is_empty() {
        let submenu = Submenu::new(app, labels.recent_spaces, true)?;
        for space in recent_spaces.iter().take(MAX_RECENT_SPACES) {
            let item_id = format!("{RECENT_SPACE_PREFIX}{}", space.space_id);
            let item = MenuItem::with_id(app, item_id, &space.title, true, None::<&str>)?;
            submenu.append(&item)?;
        }
        menu.append(&submenu)?;
    }
    menu.append(&sep_top)?;
    menu.append(&show)?;
    menu.append(&sep_bottom)?;
    menu.append(&quit)?;
    Ok(menu)
}

pub fn install<R: Runtime>(app: &AppHandle<R>, locale: LocalePreference) -> tauri::Result<()> {
    let recent = {
        let mut guard = TRAY_STATE.lock().unwrap_or_else(PoisonError::into_inner);
        guard.locale = locale;
        guard.recent_spaces.clone()
    };
    let menu = build_menu(app, locale, &recent)?;
    let mut tray = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("Knovum")
        .menu(&menu)
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, event| handle_tray_menu_event(app, event.id.as_ref()))
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                #[cfg(target_os = "windows")]
                show_main_window(tray.app_handle());

                #[cfg(target_os = "macos")]
                let _ = tray;
            }
        });

    let tray_icon = load_tray_icon().or_else(|| app.default_window_icon().cloned());
    if let Some(icon) = tray_icon {
        tray = tray.icon(icon);
        #[cfg(target_os = "macos")]
        {
            tray = tray.icon_as_template(true);
        }
    }
    tray.build(app)?;
    Ok(())
}

pub fn rebuild<R: Runtime>(app: &AppHandle<R>, locale: LocalePreference) -> tauri::Result<()> {
    let recent = {
        let mut guard = TRAY_STATE.lock().unwrap_or_else(PoisonError::into_inner);
        guard.locale = locale;
        guard.recent_spaces.clone()
    };
    let menu = build_menu(app, locale, &recent)?;
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        tray.set_menu(Some(menu))?;
        return Ok(());
    }
    install(app, locale)
}

pub fn update_recent_spaces<R: Runtime>(
    app: &AppHandle<R>,
    spaces: Vec<TrayRecentSpace>,
) -> tauri::Result<()> {
    let (locale, recent) = {
        let mut guard = TRAY_STATE.lock().unwrap_or_else(PoisonError::into_inner);
        guard.recent_spaces = spaces.into_iter().take(MAX_RECENT_SPACES).collect();
        (guard.locale, guard.recent_spaces.clone())
    };
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let menu = build_menu(app, locale, &recent)?;
        tray.set_menu(Some(menu))?;
    }
    Ok(())
}

pub fn ensure_installed<R: Runtime>(
    app: &AppHandle<R>,
    locale: LocalePreference,
) -> tauri::Result<()> {
    if app.tray_by_id(TRAY_ID).is_none() {
        install(app, locale)?;
    }
    Ok(())
}

fn handle_tray_menu_event<R: Runtime>(app: &AppHandle<R>, item_id: &str) {
    match item_id {
        "quick-capture" => {
            if let Err(error) = quick_capture::show(app) {
                log::error!("failed to open quick-capture from tray: {error}");
            }
        }
        "open-inbox" => {
            let payload = QuickCaptureNavigatePayload {
                space_id: None,
                node_id: None,
                open_inbox: true,
            };
            if let Err(error) = quick_capture::navigate_main(app, payload) {
                log::error!("failed to open inbox from tray: {error}");
            }
        }
        "show" => show_main_window(app),
        "quit" => super::request_app_exit(app),
        other => {
            if let Some(space_id) = other.strip_prefix(RECENT_SPACE_PREFIX) {
                let payload = QuickCaptureNavigatePayload {
                    space_id: Some(space_id.to_string()),
                    node_id: None,
                    open_inbox: false,
                };
                if let Err(error) = quick_capture::navigate_main(app, payload) {
                    log::error!("failed to open recent space from tray: {error}");
                }
            }
        }
    }
}

fn show_main_window<R: Runtime>(app: &AppHandle<R>) {
    if let Err(error) = crate::desktop::window::focus_main(app) {
        log::error!("failed to focus main window: {error}");
    }
}

fn load_tray_icon() -> Option<tauri::image::Image<'static>> {
    let img = match image::load_from_memory(include_bytes!("../../icons/tray_icon.png")) {
        Ok(img) => img,
        Err(error) => {
            log::warn!("failed to load tray icon: {error}");
            return None;
        }
    };
    let rgba = img.to_rgba8();
    let (width, height) = rgba.dimensions();
    Some(tauri::image::Image::new_owned(
        rgba.into_raw(),
        width,
        height,
    ))
}
