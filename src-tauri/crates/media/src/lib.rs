pub mod acquisition;
pub mod audio_preparation;
pub mod ffmpeg;
pub mod file_inspection;
pub mod images;
pub mod loudness;
pub mod prepared_audio;
pub mod preset_voices;
pub mod speech_jobs;
pub mod speech_voice;
pub mod subtitle_timing;
pub mod transcript;
pub mod voice_contracts;
pub mod wav;
pub mod waveform;
pub mod workspace;

pub const TRANSCRIPTION_CANCELLED: &str = "media-transcription-cancelled";
