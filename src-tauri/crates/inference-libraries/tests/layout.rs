#[path = "../build_support/layout.rs"]
mod layout;

use std::fs;
use std::path::PathBuf;

fn fixture(name: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!(
        "knovum-compiled-test-{}-{name}",
        std::process::id()
    ));
    let _ = fs::remove_dir_all(&root);
    fs::create_dir_all(root.join("compiled-libraries/whisper")).unwrap();
    for name in [
        "libonnxruntime.1.22.1.dylib",
        "compiled-libraries/audiocpp.dylib",
        "compiled-libraries/knovum_voice.dylib",
        "compiled-libraries/sherpa-onnx-c-api.dylib",
        "compiled-libraries/whisper/libwhisper.dylib",
    ] {
        fs::write(root.join(name), b"compiled bytes").unwrap();
    }
    root
}

#[test]
fn incomplete_and_linked_layouts_fail_before_sealing() {
    let root = fixture("inventory");
    let files = layout::inventory(&root).unwrap();
    layout::require_libraries(&files, "x86_64-apple-darwin").unwrap();
    fs::remove_file(root.join("compiled-libraries/knovum_voice.dylib")).unwrap();
    assert!(
        layout::require_libraries(&layout::inventory(&root).unwrap(), "x86_64-apple-darwin")
            .is_err()
    );
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink("/etc/passwd", root.join("escaped.dylib")).unwrap();
        assert!(layout::inventory(&root).is_err());
    }
    fs::remove_dir_all(root).unwrap();
}
