pub(crate) mod creation;
pub(crate) mod management;
pub(crate) mod reference_preparation;
pub(crate) mod signal_quality;

pub fn plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("voices")
        .invoke_handler(tauri::generate_handler![
            crate::spaces::speech_studio::commands::list_voice_revisions,
            crate::spaces::speech_studio::commands::create_preset_voice,
            crate::spaces::speech_studio::preset_voices::list_preset_voices,
            crate::spaces::speech_studio::execution::preview_voice,
            crate::spaces::speech_studio::execution::discard_speech_preview,
            crate::spaces::speech_studio::voice_candidates::commands::draft_voice_candidate,
            crate::spaces::speech_studio::voice_candidates::commands::get_voice_candidate,
            crate::spaces::speech_studio::voice_candidates::commands::list_voice_candidates,
            crate::spaces::speech_studio::voice_candidates::commands::get_active_voice_candidate_run,
            crate::spaces::speech_studio::voice_candidates::commands::mark_voice_candidate_auditioned,
            crate::spaces::speech_studio::voice_candidates::commands::discard_voice_candidate,
            signal_quality::inspect_speech_audio,
            management::list_voice_profiles,
            management::rename_voice_profile,
            management::revise_voice_profile,
            management::archive_voice_profile,
            management::unarchive_voice_profile,
            management::delete_voice_profile,
            reference_preparation::prepare_voice_reference,
            reference_preparation::authorize_voice_reference_source,
            creation::create_candidate_voice,
        ])
        .build()
}
