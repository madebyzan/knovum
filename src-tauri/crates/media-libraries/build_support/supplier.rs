pub const VERSION: &str = "9.0.2";
pub const LICENSE_FILENAME: &str = "COPYING.GPLv3";
pub const LICENSE_URL: &str =
    "https://raw.githubusercontent.com/FFmpeg/FFmpeg/n9.0.2/COPYING.GPLv3";
pub const LICENSE_SHA256: &str = "8ceb4b9ee5adedde47b31e975c1d90c73ad27b6b165a1dcd80c7c545eb65b903";

pub struct RemoteNotice {
    pub filename: &'static str,
    pub url: &'static str,
    pub sha256: &'static str,
}

pub struct ArchiveNotice {
    pub filename: &'static str,
    pub entry: &'static str,
}

pub struct MediaSupplier {
    pub version_prefix: &'static str,
    pub url: &'static str,
    pub sha256: &'static str,
    pub entry: &'static str,
    pub remote_notices: &'static [RemoteNotice],
    pub archive_notices: &'static [ArchiveNotice],
}

const MACOS_ARM64_NOTICES: &[RemoteNotice] = &[RemoteNotice {
    filename: "supplier-build.txt",
    url: "https://ffmpeg.martin-riedl.de/download/macos/arm64/1789931890_9.0.2/versions.txt",
    sha256: "fc92572e752e09b20e7ff28d64fb7096f7bc1a0d589b2e40f17ac91b7fd0ca61",
}];

const MACOS_X64_NOTICES: &[RemoteNotice] = &[RemoteNotice {
    filename: "supplier-build.txt",
    url: "https://ffmpeg.martin-riedl.de/download/macos/amd64/1789931006_9.0.2/versions.txt",
    sha256: "64347e66bb487d52c6a8a43180028dc2a4d1dc0519ec81233d55e2bd59ebd98e",
}];

const WINDOWS_X64_ARCHIVE_NOTICES: &[ArchiveNotice] = &[
    ArchiveNotice {
        filename: "LICENSE",
        entry: "ffmpeg-9.0.2-essentials_build/LICENSE",
    },
    ArchiveNotice {
        filename: "supplier-build.txt",
        entry: "ffmpeg-9.0.2-essentials_build/README.txt",
    },
];

const LINUX_X64_ARCHIVE_NOTICES: &[ArchiveNotice] = &[ArchiveNotice {
    filename: "supplier-build.txt",
    entry: "ffmpeg-n9.0.2-39-g7adfbe40dc-linux64-gpl-9.0/LICENSE.txt",
}];

pub fn supplier(platform: &str) -> MediaSupplier {
    match platform {
        "macos-arm64" => MediaSupplier {
            version_prefix: VERSION,
            url: "https://ffmpeg.martin-riedl.de/download/macos/arm64/1789931890_9.0.2/ffmpeg.zip",
            sha256: "c8ed4c4e6978a03c485edbfe4e0a5dc2380f8a30bba5150531b31b094492d924",
            entry: "ffmpeg",
            remote_notices: MACOS_ARM64_NOTICES,
            archive_notices: &[],
        },
        "macos-x64" => MediaSupplier {
            version_prefix: VERSION,
            url: "https://ffmpeg.martin-riedl.de/download/macos/amd64/1789931006_9.0.2/ffmpeg.zip",
            sha256: "7c6b4125b191cbf773832dc51f424cf2b6bb7da43007d1e066f95909e47cacd4",
            entry: "ffmpeg",
            remote_notices: MACOS_X64_NOTICES,
            archive_notices: &[],
        },
        "windows-x64" => MediaSupplier {
            version_prefix: VERSION,
            url: "https://github.com/GyanD/codexffmpeg/releases/download/9.0.2/ffmpeg-9.0.2-essentials_build.zip",
            sha256: "60f467265b1e312373dbcd92200c2618a74850f98d3d078e94296bb3fa2047ba",
            entry: "ffmpeg-9.0.2-essentials_build/bin/ffmpeg.exe",
            remote_notices: &[],
            archive_notices: WINDOWS_X64_ARCHIVE_NOTICES,
        },
        "linux-x64" => MediaSupplier {
            version_prefix: "n9.0.2",
            url: "https://github.com/BtbN/FFmpeg-Builds/releases/download/autobuild-2026-10-31-12-59/ffmpeg-n9.0.2-39-g7adfbe40dc-linux64-gpl-9.0.tar.xz",
            sha256: "73e29a56974ae5a651133a04584c7483b21afe941e17dc91d79814a758b608d3",
            entry: "ffmpeg-n9.0.2-39-g7adfbe40dc-linux64-gpl-9.0/bin/ffmpeg",
            remote_notices: &[],
            archive_notices: LINUX_X64_ARCHIVE_NOTICES,
        },
        _ => panic!("Unsupported media platform: {platform}"),
    }
}
