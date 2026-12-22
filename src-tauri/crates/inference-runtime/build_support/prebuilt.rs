use std::fs;
use std::path::Path;

use crate::artifact_fetch;

pub const VERSION: &str = "v0.0.2";

const DEFAULT_BASE_URL: &str =
    "https://github.com/madebyzan/knovum-inference-runtime/releases/download/v0.0.2";

pub struct Asset {
    pub filename: &'static str,
    pub sha256: &'static str,
}

pub fn asset(platform: &str) -> Asset {
    match platform {
        "macos-arm64" => Asset {
            filename: "knovum-inference-runtime-v0.0.2-macos-arm64.tar.gz",
            sha256: "95f3cf386deadbca1fc3bf86491b6a297fd9bbca3de010840adb3d5d41d11707",
        },
        "macos-x64" => Asset {
            filename: "knovum-inference-runtime-v0.0.2-macos-x64.tar.gz",
            sha256: "a0fca57df7e1c36e77471a360b213271bdadcd29898d0808101780aff6322fba",
        },
        "windows-x64" => Asset {
            filename: "knovum-inference-runtime-v0.0.2-windows-x64.zip",
            sha256: "0f1d32792216adb91872cb78842a63eda4984048abb73a719c4745b4ae45ac77",
        },
        "linux-x64" => Asset {
            filename: "knovum-inference-runtime-v0.0.2-linux-x64.tar.gz",
            sha256: "4478a7b090e50415f1a52a0caac6a7e71c07545a390ff4d38b078ab08e95e8dd",
        },
        _ => panic!("Unsupported prebuilt inference platform: {platform}"),
    }
}

pub fn install_prebuilt_archive(platform: &str, root: &Path) {
    let asset = asset(platform);
    let base_url = std::env::var("KNOVUM_INFERENCE_RUNTIME_BASE_URL")
        .unwrap_or_else(|_| DEFAULT_BASE_URL.to_owned());
    let url = format!("{base_url}/{}", asset.filename);
    let archive = root
        .parent()
        .expect("OUT_DIR owns the runtime install tree")
        .join(asset.filename);
    artifact_fetch::download_verified(&url, asset.sha256, &archive);
    artifact_fetch::extract_archive(&archive, root);
    let _ = fs::remove_file(&archive);
}
