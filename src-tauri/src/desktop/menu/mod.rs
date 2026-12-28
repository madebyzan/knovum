use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{
    menu::{Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu, WINDOW_SUBMENU_ID},
    AppHandle, Emitter, EventTarget, Manager, Runtime,
};

use super::locale::{labels, MenuLabels};
use super::QUICK_CAPTURE_WINDOW_LABEL;
use crate::preferences::LocalePreference;
mod state;

static INSTALLED_LOCALE: Mutex<Option<LocalePreference>> = Mutex::new(None);
/// Wry's `WryWebViewParent::keyDown:` re-invokes `mainMenu().performKeyEquivalent:` when WKWebView
/// bubbles an unhandled Cmd+V/C/X/A event, causing a single physical keypress to fire the custom
/// menu item twice (often with the exact same `NSEvent.timestamp()`). Deduplicate identical
/// non-repeatable editing menu chords by event timestamp and time window.
#[derive(Clone, Copy)]
struct LastEditingMenuFire {
    command_id: &'static str,
    event_timestamp: Option<f64>,
    at: Instant,
}

static LAST_EDITING_MENU_FIRE: Mutex<Option<LastEditingMenuFire>> = Mutex::new(None);
const EDITING_MENU_DEDUP_WINDOW: Duration = Duration::from_millis(200);

const COMMAND_EVENT: &str = crate::foundation::tauri_events::COMMANDS_RUN;
const CHECK_FOR_UPDATES_ID: &str = "application.check-for-updates";
const COMMAND_PALETTE_ID: &str = "shell.command-palette";
const SETTINGS_ID: &str = "navigate.settings";
const NEW_SPACE_ID: &str = "spaces.new-space";
const REOPEN_CLOSED_TAB_ID: &str = "spaces.reopen-closed-tab";
const CLOSE_TAB_ID: &str = "spaces.close-tab";
const FILE_MENU_ID: &str = "knovum.file";
const EDIT_MENU_ID: &str = "knovum.edit";
const UNDO_ID: &str = "editing.undo";
const REDO_ID: &str = "editing.redo";
const CUT_ID: &str = "editing.cut";
const COPY_ID: &str = "editing.copy";
const PASTE_ID: &str = "editing.paste";
const SELECT_ALL_ID: &str = "editing.select-all";
/// Every menu item is a renderer command, so the identifier is the whole contract between them.
const COMMAND_IDS: [&str; 12] = [
    CHECK_FOR_UPDATES_ID,
    COMMAND_PALETTE_ID,
    SETTINGS_ID,
    NEW_SPACE_ID,
    REOPEN_CLOSED_TAB_ID,
    CLOSE_TAB_ID,
    UNDO_ID,
    REDO_ID,
    CUT_ID,
    COPY_ID,
    PASTE_ID,
    SELECT_ALL_ID,
];

pub fn build<R: Runtime>(app: &AppHandle<R>, locale: LocalePreference) -> tauri::Result<Menu<R>> {
    let menu = build_for_locale(app, locale)?;
    if let Ok(mut installed) = INSTALLED_LOCALE.lock() {
        *installed = Some(locale);
    }
    Ok(menu)
}

fn build_for_locale<R: Runtime>(
    app: &AppHandle<R>,
    locale: LocalePreference,
) -> tauri::Result<Menu<R>> {
    let labels = &labels(locale).map_err(std::io::Error::other)?.menu;
    let menu = Menu::default(app)?;
    let check_for_updates = MenuItem::with_id(
        app,
        CHECK_FOR_UPDATES_ID,
        labels.check_for_updates,
        true,
        None::<&str>,
    )?;
    let settings = MenuItem::with_id(app, SETTINGS_ID, labels.settings, true, Some("CmdOrCtrl+,"))?;
    let command_palette = MenuItem::with_id(
        app,
        COMMAND_PALETTE_ID,
        labels.command_palette,
        true,
        Some("CmdOrCtrl+K"),
    )?;

    let default_items = menu.items()?;
    if let Some(app_menu) = default_items.first() {
        if let Some(submenu) = app_menu.as_submenu() {
            submenu.insert(&check_for_updates, 2)?;
            submenu.insert(&settings, 3)?;
            submenu.insert(&command_palette, 4)?;
        }
    }

    let new_space = MenuItem::with_id(
        app,
        NEW_SPACE_ID,
        labels.new_space,
        true,
        Some("CmdOrCtrl+T"),
    )?;
    let reopen_closed_tab = MenuItem::with_id(
        app,
        REOPEN_CLOSED_TAB_ID,
        labels.reopen_closed_tab,
        true,
        Some("CmdOrCtrl+Shift+T"),
    )?;
    let file_separator = PredefinedMenuItem::separator(app)?;
    let close_tab = MenuItem::with_id(
        app,
        CLOSE_TAB_ID,
        labels.close_tab,
        true,
        Some("CmdOrCtrl+W"),
    )?;
    let file_submenu = Submenu::with_id_and_items(
        app,
        FILE_MENU_ID,
        labels.file,
        true,
        &[&new_space, &reopen_closed_tab, &file_separator, &close_tab],
    )?;
    menu.remove_at(1)?;
    menu.insert(&file_submenu, 1)?;
    remove_window_close_item(&menu)?;

    let edit = edit_submenu(app, labels)?;
    menu.remove_at(2)?;
    menu.insert(&edit, 2)?;

    Ok(menu)
}

/// macOS resolves the standard editing chords through the Application Menu, never inside the
/// webview, so every item owns its native accelerator and the renderer decides whether the focused
/// text control or the active surface performs it.
fn edit_submenu<R: Runtime>(app: &AppHandle<R>, labels: &MenuLabels) -> tauri::Result<Submenu<R>> {
    let item = |id: &str, text: &str, accelerator: &str| {
        MenuItem::with_id(app, id, text, true, Some(accelerator))
    };
    let undo = item(UNDO_ID, labels.undo, "CmdOrCtrl+Z")?;
    let redo = item(REDO_ID, labels.redo, "CmdOrCtrl+Shift+Z")?;
    let cut = item(CUT_ID, labels.cut, "CmdOrCtrl+X")?;
    let copy = item(COPY_ID, labels.copy, "CmdOrCtrl+C")?;
    let paste = item(PASTE_ID, labels.paste, "CmdOrCtrl+V")?;
    let select_all = item(SELECT_ALL_ID, labels.select_all, "CmdOrCtrl+A")?;
    Submenu::with_id_and_items(
        app,
        EDIT_MENU_ID,
        labels.edit,
        true,
        &[
            &undo,
            &redo,
            &PredefinedMenuItem::separator(app)?,
            &cut,
            &copy,
            &paste,
            &PredefinedMenuItem::separator(app)?,
            &select_all,
        ],
    )
}

fn remove_window_close_item<R: Runtime>(menu: &Menu<R>) -> tauri::Result<()> {
    let window_menu = menu
        .get(WINDOW_SUBMENU_ID)
        .and_then(|item| item.as_submenu().cloned())
        .ok_or_else(|| std::io::Error::other("Native Window menu is not installed"))?;
    let items = window_menu.items()?;
    let close_index = items
        .len()
        .checked_sub(1)
        .filter(|index| items[*index].as_predefined_menuitem().is_some())
        .ok_or_else(|| std::io::Error::other("Native Close Window menu item is missing"))?;
    window_menu.remove_at(close_index)?;
    Ok(())
}

pub fn rebuild<R: Runtime>(app: &AppHandle<R>, locale: LocalePreference) -> tauri::Result<()> {
    if INSTALLED_LOCALE
        .lock()
        .is_ok_and(|installed| *installed == Some(locale))
    {
        return Ok(());
    }
    let workspace_state = state::read(app)?;
    app.set_menu(build(app, locale)?)?;
    state::write(app, workspace_state)?;
    Ok(())
}

pub fn set_workspace_state<R: Runtime>(
    app: &AppHandle<R>,
    state: super::WorkspaceMenuState,
) -> tauri::Result<()> {
    state::write(app, state)
}

fn command_target_label(quick_capture_visible: bool, quick_capture_focused: bool) -> &'static str {
    if quick_capture_visible && quick_capture_focused {
        QUICK_CAPTURE_WINDOW_LABEL
    } else {
        super::MAIN_WINDOW_LABEL
    }
}

#[cfg(all(
    target_os = "macos",
    any(target_arch = "aarch64", target_arch = "x86_64")
))]
fn current_event_timestamp() -> Option<f64> {
    let mtm = objc2::MainThreadMarker::new()?;
    let event = objc2_app_kit::NSApplication::sharedApplication(mtm).currentEvent()?;
    Some(event.timestamp())
}

#[cfg(not(all(
    target_os = "macos",
    any(target_arch = "aarch64", target_arch = "x86_64")
)))]
fn current_event_timestamp() -> Option<f64> {
    None
}

fn is_duplicate_editing_chord(command_id: &str) -> bool {
    let key = match command_id {
        PASTE_ID => PASTE_ID,
        CUT_ID => CUT_ID,
        COPY_ID => COPY_ID,
        SELECT_ALL_ID => SELECT_ALL_ID,
        _ => return false,
    };
    let now = Instant::now();
    let event_timestamp = current_event_timestamp();
    if let Ok(mut guard) = LAST_EDITING_MENU_FIRE.lock() {
        if let Some(prev) = *guard {
            let same_event = event_timestamp.is_some() && prev.event_timestamp == event_timestamp;
            let within_window = now.duration_since(prev.at) < EDITING_MENU_DEDUP_WINDOW;
            if prev.command_id == key && (same_event || within_window) {
                return true;
            }
        }
        *guard = Some(LastEditingMenuFire {
            command_id: key,
            event_timestamp,
            at: now,
        });
    }
    false
}

pub fn handle_event<R: Runtime>(app: &AppHandle<R>, event: MenuEvent) {
    let command_id = event.id().as_ref();
    if !COMMAND_IDS.contains(&command_id) || is_duplicate_editing_chord(command_id) {
        return;
    }
    let (quick_capture_visible, quick_capture_focused) = app
        .get_webview_window(QUICK_CAPTURE_WINDOW_LABEL)
        .map(|win| {
            (
                win.is_visible().unwrap_or(false),
                win.is_focused().unwrap_or(false),
            )
        })
        .unwrap_or((false, false));
    let target = command_target_label(quick_capture_visible, quick_capture_focused);
    if let Err(error) = app.emit_to(EventTarget::window(target), COMMAND_EVENT, command_id) {
        log::error!("failed to handle application menu command: {error}");
    }
}

#[cfg(test)]
#[path = "../tests/menu.rs"]
mod tests;
