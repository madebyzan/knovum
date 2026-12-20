use super::{isolate_environment, set_runtime_library_path};
use std::{ffi::OsStr, path::Path, process::Command};

#[test]
fn inference_environment_removes_private_python_and_provider_credentials() {
    let mut command = Command::new("unused-test-command");
    for name in ["PYTHONPATH", "HF_TOKEN", "ORT_DYLIB_PATH"] {
        command.env(name, "untrusted");
    }
    command.env("KNOVUM_ENV_SENTINEL", "preserved");
    isolate_environment(&mut command);
    for name in ["PYTHONPATH", "HF_TOKEN", "ORT_DYLIB_PATH"] {
        assert!(command
            .get_envs()
            .find(|(key, _)| *key == OsStr::new(name))
            .unwrap()
            .1
            .is_none());
    }
    assert_eq!(
        command
            .get_envs()
            .find(|(key, _)| *key == OsStr::new("KNOVUM_ENV_SENTINEL"))
            .unwrap()
            .1,
        Some(OsStr::new("preserved"))
    );
}

#[test]
fn inference_environment_rejects_loader_and_backend_overrides_beyond_known_names() {
    let names = [
        "DYLD_VERSIONED_LIBRARY_PATH",
        "DYLD_IMAGE_SUFFIX",
        "LD_AUDIT",
        "GGML_METAL_PATH_RESOURCES",
        "VK_DRIVER_FILES",
        "VK_INSTANCE_LAYERS",
    ];
    let mut command = Command::new("unused-test-command");
    for name in names {
        command.env(name, "untrusted");
    }
    isolate_environment(&mut command);
    for name in names {
        assert!(
            command
                .get_envs()
                .find(|(key, _)| *key == OsStr::new(name))
                .unwrap()
                .1
                .is_none(),
            "Shared-library loader override survived: {name}"
        );
    }
}

#[cfg(target_os = "linux")]
#[test]
fn inference_environment_restores_only_the_packaged_runtime_library_path() {
    let mut command = Command::new("unused-test-command");
    command.env("LD_LIBRARY_PATH", "/untrusted");
    isolate_environment(&mut command);
    set_runtime_library_path(&mut command, Path::new("/opt/knovum/runtime"));
    let value = command
        .get_envs()
        .find(|(key, _)| *key == OsStr::new("LD_LIBRARY_PATH"))
        .and_then(|(_, value)| value)
        .expect("packaged loader path");
    let paths = std::env::split_paths(value).collect::<Vec<_>>();
    assert_eq!(paths[0], Path::new("/opt/knovum/runtime/bin"));
    assert_eq!(paths[1], Path::new("/opt/knovum/runtime"));
}
