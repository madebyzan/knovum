pub(crate) mod creation;
pub(crate) mod management;
pub(crate) mod reference_preparation;
pub(crate) mod signal_quality;

pub fn plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("voices")
        .invoke_handler(tauri::generate_handler![
            crate::spaces::speech_studio::commands::list_revisions,
            crate::spaces::speech_studio::commands::create_preset,
            crate::spaces::speech_studio::preset_voices::list_presets,
            crate::spaces::speech_studio::execution::preview,
            crate::spaces::speech_studio::execution::discard_preview,
            crate::spaces::speech_studio::voice_candidates::commands::draft_candidate,
            crate::spaces::speech_studio::voice_candidates::commands::get_candidate,
            crate::spaces::speech_studio::voice_candidates::commands::list_candidates,
            crate::spaces::speech_studio::voice_candidates::commands::get_active_candidate_run,
            crate::spaces::speech_studio::voice_candidates::commands::mark_candidate_auditioned,
            crate::spaces::speech_studio::voice_candidates::commands::discard_candidate,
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
