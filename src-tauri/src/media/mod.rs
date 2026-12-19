pub(crate) mod acquisition;
pub(crate) mod audio_preparation;
pub(crate) mod ffmpeg;
pub(crate) mod loudness;
pub(crate) mod prepared_audio;
pub(crate) mod preset_voices;
pub(crate) mod speech_jobs;
pub(crate) mod speech_voice;
pub(crate) mod subtitle_timing;
pub(crate) mod transcript;
pub(crate) mod voice_contracts;
pub(crate) mod wav;
pub(crate) mod waveform;
pub(crate) mod workspace;

pub(crate) const TRANSCRIPTION_CANCELLED: &str = "media-transcription-cancelled";
