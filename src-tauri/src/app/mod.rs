pub(crate) mod resources;
mod task_projection;
pub(crate) mod tauri_commands;
mod voices_host;

use std::sync::Arc;
use tauri::{AppHandle, Builder, Manager, Wry};

use crate::desktop::{
    global_shortcuts::{GlobalShortcutAction, GlobalShortcutDispatcher},
    updater, window, QUICK_CAPTURE_WINDOW_LABEL,
};
use crate::{ai, desktop, extensions, secrets, spaces};

pub(crate) fn run() {
    #[cfg(target_os = "linux")]
    configure_linux_webview_environment();
    let builder = platform_builder(base_builder());
    let app = finish(builder);
    app.run(|app, event| {
        if matches!(event, tauri::RunEvent::Exit) {
            tauri::async_runtime::block_on(async {
                crate::local_gateway::shutdown(app).await;
                crate::agent_runtime::process::pool::shutdown().await;
            });
        }
        desktop::handle_run_event(app, &event);
    });
}

#[cfg(target_os = "linux")]
fn configure_linux_webview_environment() {
    let wayland_session = std::env::var_os("WAYLAND_DISPLAY").is_some()
        || std::env::var("XDG_SESSION_TYPE")
            .is_ok_and(|value| value.eq_ignore_ascii_case("wayland"));
    let nvidia_loaded = std::path::Path::new("/sys/module/nvidia").is_dir()
        || std::env::var("NVIDIA_VISIBLE_DEVICES")
            .is_ok_and(|value| !value.trim().is_empty() && !value.eq_ignore_ascii_case("none"));
    if wayland_session
        && nvidia_loaded
        && std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none()
    {
        // WebKitGTK's DMABUF path can produce a blank surface or crash while resizing on NVIDIA
        // Wayland sessions. Keep an explicit user override intact when one is already configured.
        unsafe { std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1") };
    }
}

fn base_builder() -> Builder<Wry> {
    let builder = Builder::default()
        .register_uri_scheme_protocol(
            desktop::READER_PREVIEW_SCHEME,
            spaces::reader_webview::handle_preview_protocol,
        )
        .on_webview_event(desktop::file_drop::authorize_drop)
        .on_page_load(|webview, payload| {
            if webview.label() == "main"
                && payload.event() == tauri::webview::PageLoadEvent::Started
            {
                desktop::renderer_loading(webview.app_handle());
            }
        })
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Err(error) = window::focus_main(app) {
                log::error!("failed to focus existing instance: {error}");
            }
        }))
        .plugin(log_plugin())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(crate::backup::plugin())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_clipboard::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(window_state_plugin())
        .plugin(desktop::plugin())
        .plugin(resources::plugin())
        .plugin(secrets::plugin())
        .plugin(crate::object_storage::plugin())
        .plugin(ai::plugin())
        .plugin(extensions::plugin())
        .plugin(spaces::plugin())
        .plugin(crate::local_gateway::plugin())
        .plugin(crate::voices::plugin());
    dictation_builder(builder)
}

#[cfg(knovum_supported_desktop)]
fn dictation_builder(builder: Builder<Wry>) -> Builder<Wry> {
    builder
        .plugin(desktop::global_shortcuts::plugin())
        .plugin(crate::dictation::plugin())
}

#[cfg(not(knovum_supported_desktop))]
fn dictation_builder(builder: Builder<Wry>) -> Builder<Wry> {
    builder.plugin(crate::dictation::unsupported::plugin())
}

fn dispatch_global_shortcut(app: &AppHandle<Wry>, action: GlobalShortcutAction, pressed: bool) {
    match action {
        GlobalShortcutAction::Dictation => {
            #[cfg(knovum_supported_desktop)]
            crate::dictation::dispatch_shortcut(app, pressed);
            #[cfg(not(knovum_supported_desktop))]
            let _ = (app, pressed);
        }
        GlobalShortcutAction::QuickCapture => {
            if pressed {
                desktop::quick_capture::toggle(app);
            }
        }
    }
}

fn log_plugin() -> tauri::plugin::TauriPlugin<Wry> {
    tauri_plugin_log::Builder::new()
        .max_file_size(2_000_000)
        .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepSome(5))
        .level(log::LevelFilter::Info)
        .build()
}

fn window_state_plugin() -> tauri::plugin::TauriPlugin<Wry> {
    tauri_plugin_window_state::Builder::default()
        .with_denylist(&[QUICK_CAPTURE_WINDOW_LABEL])
        .with_state_flags(
            tauri_plugin_window_state::StateFlags::SIZE
                | tauri_plugin_window_state::StateFlags::POSITION
                | tauri_plugin_window_state::StateFlags::MAXIMIZED
                | tauri_plugin_window_state::StateFlags::FULLSCREEN,
        )
        .build()
}

#[cfg(target_os = "macos")]
fn platform_builder(builder: Builder<Wry>) -> Builder<Wry> {
    builder
        .menu(desktop::build_menu)
        .on_menu_event(desktop::handle_menu_event)
}

#[cfg(not(target_os = "macos"))]
fn platform_builder(builder: Builder<Wry>) -> Builder<Wry> {
    builder
}

#[cfg(feature = "e2e")]
fn e2e_builder(builder: Builder<Wry>) -> Builder<Wry> {
    builder
        .plugin(tauri_plugin_wdio::init())
        .plugin(tauri_plugin_wdio_webdriver::init())
}

#[cfg(not(feature = "e2e"))]
fn e2e_builder(builder: Builder<Wry>) -> Builder<Wry> {
    builder
}

fn finish(builder: Builder<Wry>) -> tauri::App<Wry> {
    e2e_builder(builder)
        .on_window_event(desktop::handle_window_event)
        .setup(|app| {
            app.manage(GlobalShortcutDispatcher(dispatch_global_shortcut));
            desktop::install(app.handle());
            app.manage(crate::backup::MaintenanceShellHook::<tauri::Wry> {
                set_progress: desktop::set_maintenance_progress::<tauri::Wry>,
                finish_progress: desktop::finish_maintenance_progress::<tauri::Wry>,
                restart_for_maintenance: desktop::restart_for_maintenance::<tauri::Wry>,
            });
            #[cfg(knovum_supported_desktop)]
            app.manage(crate::dictation::WindowFocusHook(
                desktop::window::focus_main::<tauri::Wry>,
            ));
            #[cfg(knovum_supported_desktop)]
            app.manage(crate::dictation::InboxCaptureHook(|app, payload| {
                Box::pin(spaces::ingestion::voice_capture::capture_voice_to_inbox(
                    app,
                    payload.text,
                    payload.source_application_name,
                    payload.captured_at_ms,
                ))
            }));
            task_projection::install(app.handle());
            secrets::install(app.handle()).map_err(std::io::Error::other)?;
            crate::object_storage::install(app.handle()).map_err(std::io::Error::other)?;
            updater::setup(app.handle())?;
            crate::external_agents::install(app.handle());
            app.manage(crate::local_gateway::WindowFocusHook(
                desktop::window::focus_main::<tauri::Wry>,
            ));
            crate::local_gateway::install(app.handle());
            app.manage(crate::voices::VoicesHostHook(Arc::new(
                voices_host::AppVoicesHost,
            )));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Tauri application")
}
