pub(crate) mod candidates;
pub(crate) mod commands;
pub(crate) mod creation;
pub(crate) mod host;
pub(crate) mod preview;
pub(crate) mod profiles;
pub(crate) mod reference_preparation;
pub(crate) mod signal_quality;

pub(crate) use host::VoicesHostHook;

pub fn plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("voices")
        .invoke_handler(tauri::generate_handler![
            commands::list_revisions,
            commands::create_preset,
            commands::list_presets,
            preview::preview_voice,
            preview::discard_preview,
            candidates::draft_candidate,
            candidates::get_candidate,
            candidates::list_candidates,
            candidates::get_active_candidate_run,
            candidates::mark_candidate_auditioned,
            candidates::discard_candidate,
            signal_quality::inspect_audio_signal,
            profiles::list_profiles,
            profiles::rename_profile,
            profiles::revise_profile,
            profiles::archive_profile,
            profiles::unarchive_profile,
            profiles::delete_profile,
            reference_preparation::prepare_reference,
            reference_preparation::authorize_reference_source,
            creation::create_profile_from_candidate,
        ])
        .build()
}
