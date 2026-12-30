//! Ownership of the pinned audio.cpp C ABI.
//!
//! Every audio.cpp-backed capability opens one [`Session`] and drives it with [`Request`]s. Handle
//! lifetimes, status checks and the borrowed views a result hands out are kept here once, so no
//! capability repeats the FFI discipline or can free a handle twice.

mod output;
mod request;

pub(super) use output::Output;
pub(super) use request::Request;

use super::ffi::{self, audio::*};
use crate::verified_runtime::VerifiedRuntime;
use std::{ffi::CStr, path::Path, ptr};

/// The C ABI this worker is built against (`audiocpp.h` 0.2.0, packed major/minor/patch).
const ABI_VERSION: u32 = 0x00_02_00;

/// What a capability opens: one model file, one family and one task on one backend.
pub(super) struct SessionSpec<'a> {
    pub(super) model: &'a Path,
    pub(super) family: &'a CStr,
    pub(super) task: &'a CStr,
    /// The host-probed device: `cpu`, `mps` or `vulkan`.
    pub(super) device: &'a str,
    pub(super) threads: u8,
    /// The error code every failure of this session reports under.
    pub(super) failure: &'static str,
}

pub(super) struct Session {
    api: AudioApi,
    handle: *mut audiocpp_session,
    failure: &'static str,
}

impl Drop for Session {
    fn drop(&mut self) {
        unsafe { self.api.audiocpp_session_free(self.handle) }
    }
}

impl Session {
    pub(super) fn open(runtime: &VerifiedRuntime, spec: SessionSpec<'_>) -> Result<Self, String> {
        let api =
            unsafe { AudioApi::from_library(ffi::load(&ffi::library(runtime, "audiocpp")?)?) }
                .map_err(|error| format!("runtime_mismatch: {error}"))?;
        if unsafe { api.audiocpp_abi_version() } != ABI_VERSION {
            return Err("runtime_mismatch: audio.cpp ABI differs".into());
        }
        let backend = match spec.device {
            "cpu" => c"cpu",
            "mps" => c"metal",
            "vulkan" => c"vulkan",
            _ => return Err("unsupported_device: audio.cpp backend is invalid".into()),
        };
        let path = ffi::string(
            spec.model
                .to_str()
                .ok_or("model_corrupt: model path is invalid")?,
        )?;
        let mut registry = ptr::null_mut();
        let mut model = ptr::null_mut();
        let mut handle = ptr::null_mut();
        check(&api, spec.failure, unsafe {
            api.audiocpp_registry_create(ptr::null(), &mut registry)
        })?;
        let opened = (|| {
            let config = audiocpp_model_config {
                family_hint: spec.family.as_ptr(),
                config_id: ptr::null(),
                weight_id: ptr::null(),
                model_spec_override: ptr::null(),
            };
            check(&api, spec.failure, unsafe {
                api.audiocpp_model_load(registry, path.as_ptr(), &config, ptr::null(), &mut model)
            })?;
            let config = audiocpp_backend_config {
                backend: backend.as_ptr(),
                device: 0,
                threads: i32::from(spec.threads),
            };
            check(&api, spec.failure, unsafe {
                api.audiocpp_session_create(
                    model,
                    spec.task.as_ptr(),
                    c"offline".as_ptr(),
                    &config,
                    ptr::null(),
                    &mut handle,
                )
            })
        })();
        // A session keeps its model and registry alive itself.
        unsafe {
            api.audiocpp_model_free(model);
            api.audiocpp_registry_free(registry);
        }
        if let Err(error) = opened {
            unsafe { api.audiocpp_session_free(handle) };
            return Err(error);
        }
        if handle.is_null() {
            return Err("model_corrupt: audio.cpp session is absent".into());
        }
        Ok(Self {
            api,
            handle,
            failure: spec.failure,
        })
    }

    pub(super) fn request(&self) -> Result<Request<'_>, String> {
        let handle = unsafe { self.api.audiocpp_request_create() };
        if handle.is_null() {
            return Err("resource_exhausted: audio.cpp request allocation failed".into());
        }
        Ok(Request::new(self, handle))
    }

    pub(super) fn run(&self, request: &Request<'_>) -> Result<Output<'_>, String> {
        let mut handle = ptr::null_mut();
        let status = unsafe {
            self.api
                .audiocpp_session_run(self.handle, request.handle(), &mut handle)
        };
        // Owned before the status is read, so a result handed out with a failure is still freed.
        let output = Output::new(self, handle);
        self.check(status)?;
        if handle.is_null() {
            return Err(format!("{}: audio.cpp returned no result", self.failure));
        }
        Ok(output)
    }

    fn check(&self, status: audiocpp_status) -> Result<(), String> {
        check(&self.api, self.failure, status)
    }
}

/// Interleaved PCM, borrowed from its owner.
#[derive(Clone, Copy)]
pub(super) struct AudioView<'a> {
    pub(super) samples: &'a [f32],
    pub(super) sample_rate: u32,
    pub(super) channels: u16,
}

impl AudioView<'_> {
    pub(super) fn frames(&self) -> usize {
        self.samples.len() / usize::from(self.channels)
    }
}

/// One aligned word, in samples of the request's audio.
pub(super) struct Word {
    pub(super) text: String,
    pub(super) start: u64,
    pub(super) end: u64,
}

fn check(api: &AudioApi, failure: &str, status: audiocpp_status) -> Result<(), String> {
    if status == 0 {
        return Ok(());
    }
    let error = unsafe { api.audiocpp_last_error() };
    let message = if error.is_null() {
        "audio.cpp call failed".into()
    } else {
        unsafe { CStr::from_ptr(error) }.to_string_lossy()
    };
    Err(format!("{failure}: {message}"))
}
