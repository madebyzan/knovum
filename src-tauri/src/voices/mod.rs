pub(crate) mod candidates;
pub(crate) mod commands;
pub(crate) mod creation;
pub(crate) mod management;
pub(crate) mod preview;
pub(crate) mod reference_preparation;
pub(crate) mod signal_quality;

pub fn plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("voices")
        .invoke_handler(tauri::generate_handler![
            commands::list_revisions,
            commands::create_preset,
            commands::list_presets,
            preview::preview,
            preview::discard_preview,
            candidates::draft_candidate,
            candidates::get_candidate,
            candidates::list_candidates,
            candidates::get_active_candidate_run,
            candidates::mark_candidate_auditioned,
            candidates::discard_candidate,
            signal_quality::inspect_audio_signal,
            management::list_profiles,
            management::rename_profile,
            management::revise_profile,
            management::archive_profile,
            management::unarchive_profile,
            management::delete_profile,
            reference_preparation::prepare_reference,
            reference_preparation::authorize_reference_source,
            creation::create_profile_from_candidate,
        ])
        .build()
}
