use std::fs;
use std::path::Path;
use std::process::Command;

use crate::supplier;

const REQUIRED_FILTERS: &[&str] = &[
    "subtitles",
    "astats",
    "loudnorm",
    "concat",
    "xfade",
    "acrossfade",
    "amix",
    "afade",
    "fade",
    "trim",
    "atrim",
    "setpts",
    "asetpts",
    "scale",
    "pad",
    "crop",
    "format",
    "fps",
    "settb",
    "aresample",
    "aformat",
    "anullsrc",
    "apad",
    "adelay",
    "anull",
    "null",
];

const REQUIRED_ENCODERS: &[&str] = &[
    "libx264",
    "aac",
    "libmp3lame",
    "flac",
    "pcm_s16le",
    "pcm_f32le",
];

fn run_capture(program: &str, args: &[&str]) -> String {
    let output = Command::new(program)
        .args(args)
        .output()
        .unwrap_or_else(|err| panic!("Failed to run {program}: {err}"));
    assert!(
        output.status.success(),
        "{program} {:?} failed: {}",
        args,
        String::from_utf8_lossy(&output.stderr)
    );
    let mut combined = String::from_utf8_lossy(&output.stdout).into_owned();
    combined.push_str(&String::from_utf8_lossy(&output.stderr));
    combined
}

#[cfg(target_os = "macos")]
fn verify_platform_dependencies(executable: &Path) {
    let output = Command::new("otool")
        .args(["-L"])
        .arg(executable)
        .output()
        .expect("otool is required on macOS to inspect media executable dependencies");
    assert!(output.status.success(), "otool -L failed");
    let stdout = String::from_utf8_lossy(&output.stdout);
    let imports: Vec<&str> = stdout.lines().skip(1).map(str::trim).collect();
    assert!(
        !imports.is_empty(),
        "Media executable has no system dependency inventory"
    );
    for dependency in imports {
        assert!(
            dependency.starts_with("/usr/lib/") || dependency.starts_with("/System/Library/"),
            "FFmpeg requires an unpackaged library: {dependency}"
        );
    }
    assert!(
        Command::new("codesign")
            .args(["--force", "--sign", "-"])
            .arg(executable)
            .status()
            .expect("codesign is required on macOS")
            .success(),
        "FFmpeg ad-hoc signing failed"
    );
}

#[cfg(target_os = "linux")]
fn verify_platform_dependencies(executable: &Path) {
    let output = Command::new("ldd")
        .arg(executable)
        .output()
        .expect("ldd is required on Linux to inspect media executable dependencies");
    assert!(output.status.success(), "ldd failed");
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(
        !stdout.trim().is_empty(),
        "Media executable has no system dependency inventory"
    );
    assert!(
        !stdout.contains("not found"),
        "FFmpeg requires an unavailable library: {stdout}"
    );
}

#[cfg(windows)]
fn find_dumpbin() -> std::path::PathBuf {
    if let Ok(output) = Command::new("where").arg("dumpbin").output() {
        if output.status.success() {
            if let Some(first) = String::from_utf8_lossy(&output.stdout).lines().next() {
                let candidate = std::path::PathBuf::from(first.trim());
                if candidate.is_file() {
                    return candidate;
                }
            }
        }
    }
    for env_key in ["ProgramFiles", "ProgramFiles(x86)"] {
        let Some(base) = std::env::var_os(env_key) else {
            continue;
        };
        let vs_root = std::path::PathBuf::from(base).join("Microsoft Visual Studio");
        if let Some(found) = find_dumpbin_under(&vs_root) {
            return found;
        }
    }
    panic!("dumpbin.exe is required on Windows to inspect media executable dependencies");
}

#[cfg(windows)]
fn find_dumpbin_under(vs_root: &Path) -> Option<std::path::PathBuf> {
    let mut matches = Vec::new();
    for year in fs::read_dir(vs_root).ok()?.flatten() {
        for edition in fs::read_dir(year.path()).ok()?.flatten() {
            let msvc = edition.path().join("VC").join("Tools").join("MSVC");
            let Ok(versions) = fs::read_dir(msvc) else {
                continue;
            };
            for version in versions.flatten() {
                let candidate = version
                    .path()
                    .join("bin")
                    .join("Hostx64")
                    .join("x64")
                    .join("dumpbin.exe");
                if candidate.is_file() {
                    matches.push(candidate);
                }
            }
        }
    }
    matches.sort();
    matches.pop()
}

#[cfg(windows)]
fn verify_platform_dependencies(executable: &Path) {
    let dumpbin = find_dumpbin();
    let output = Command::new(&dumpbin)
        .args(["/NOLOGO", "/DEPENDENTS"])
        .arg(executable)
        .output()
        .expect("dumpbin execution failed");
    assert!(output.status.success(), "dumpbin /DEPENDENTS failed");
    let allowed = fs::read_to_string("../../build_support/windows-system-libraries.json")
        .expect("windows-system-libraries.json must be readable");
    let system_root = std::env::var("SYSTEMROOT").expect("SYSTEMROOT must be set");
    let listing = String::from_utf8_lossy(&output.stdout);
    let mut count = 0usize;
    for line in listing.lines() {
        let Some(trimmed) = line.strip_prefix("    ") else {
            continue;
        };
        let name = trimmed.trim().to_ascii_lowercase();
        if !name.ends_with(".dll") && !name.ends_with(".drv") {
            continue;
        }
        count += 1;
        if name.starts_with("api-ms-") || name.starts_with("ext-ms-") {
            continue;
        }
        let quoted = format!("\"{name}\"");
        let in_system32 = Path::new(&system_root)
            .join("System32")
            .join(&name)
            .exists();
        assert!(
            allowed.contains(&quoted) && in_system32,
            "FFmpeg requires an unpackaged library: {name}"
        );
    }
    assert!(
        count > 0,
        "Media executable has no system dependency inventory"
    );
}

pub fn verify(root: &Path, executable: &Path, windows: bool) {
    verify_platform_dependencies(executable);
    let exe = executable.to_str().expect("FFmpeg path must be UTF-8");
    let version = run_capture(exe, &["-version"]);
    assert!(
        version.contains(&format!("ffmpeg version {}", supplier::VERSION)),
        "FFmpeg version differs from its source record"
    );
    let buildconf = run_capture(exe, &["-hide_banner", "-buildconf"]);
    assert!(
        !buildconf.contains("--enable-nonfree"),
        "Core FFmpeg must remain redistributable"
    );
    let evidence = root.join("build-evidence");
    fs::create_dir_all(&evidence).expect("Media build-evidence directory must be creatable");
    fs::write(evidence.join("ffmpeg-version.txt"), &version).unwrap();
    fs::write(evidence.join("ffmpeg-buildconf.txt"), &buildconf).unwrap();

    let filters = run_capture(exe, &["-hide_banner", "-filters"]);
    for filter in REQUIRED_FILTERS {
        assert!(
            filters.contains(&format!(" {filter} ")),
            "FFmpeg lacks required filter: {filter}"
        );
    }
    let encoders = run_capture(exe, &["-hide_banner", "-encoders"]);
    let hw_encoder = if windows {
        "h264_mf"
    } else if cfg!(target_os = "macos") {
        "h264_videotoolbox"
    } else {
        "libx264"
    };
    assert!(
        encoders.contains(&format!(" {hw_encoder} ")),
        "FFmpeg lacks required H.264 encoder: {hw_encoder}"
    );
    for encoder in REQUIRED_ENCODERS {
        assert!(
            encoders.contains(&format!(" {encoder} ")),
            "FFmpeg lacks required encoder: {encoder}"
        );
    }
}
