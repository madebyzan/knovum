use std::path::Path;

#[test]
fn recognizes_audio_extensions() {
    assert!(super::is_audio(Path::new("voice.ogg")));
    assert!(super::is_audio(Path::new("voice.MP3")));
    assert!(!super::is_audio(Path::new("clip.mp4")));
}
