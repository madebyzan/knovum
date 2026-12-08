use super::{AudioView, Session};
use crate::speech::ffi::{self, audio::audiocpp_request};
use std::{ffi::CStr, ptr};

pub(in crate::speech) struct Request<'a> {
    session: &'a Session,
    handle: *mut audiocpp_request,
}

impl Drop for Request<'_> {
    fn drop(&mut self) {
        unsafe { self.session.api.audiocpp_request_free(self.handle) }
    }
}

impl<'a> Request<'a> {
    pub(super) fn new(session: &'a Session, handle: *mut audiocpp_request) -> Self {
        Self { session, handle }
    }

    pub(super) fn handle(&self) -> *mut audiocpp_request {
        self.handle
    }

    /// The text to speak or align, without touching the request's `language` option.
    pub(in crate::speech) fn text(&mut self, text: &str) -> Result<(), String> {
        let text = ffi::string(text)?;
        self.session.check(unsafe {
            self.session
                .api
                .audiocpp_request_set_text(self.handle, text.as_ptr(), ptr::null())
        })
    }

    pub(in crate::speech) fn text_language(&mut self, language: &str) -> Result<(), String> {
        let language = ffi::string(language)?;
        self.session.check(unsafe {
            self.session
                .api
                .audiocpp_request_set_text_language(self.handle, language.as_ptr())
        })
    }

    /// The audio the task reads, interleaved.
    pub(in crate::speech) fn audio(&mut self, audio: AudioView<'_>) -> Result<(), String> {
        self.session.check(unsafe {
            self.session.api.audiocpp_request_set_audio(
                self.handle,
                audio.samples.as_ptr(),
                audio.frames(),
                audio.sample_rate as i32,
                i32::from(audio.channels),
            )
        })
    }

    /// The speaker a cloning family reproduces, interleaved.
    pub(in crate::speech) fn voice_audio(&mut self, audio: AudioView<'_>) -> Result<(), String> {
        self.session.check(unsafe {
            self.session.api.audiocpp_request_set_voice_audio(
                self.handle,
                audio.samples.as_ptr(),
                audio.frames(),
                audio.sample_rate as i32,
                i32::from(audio.channels),
            )
        })
    }

    pub(in crate::speech) fn option(&mut self, key: &CStr, value: &str) -> Result<(), String> {
        let value = ffi::string(value)?;
        self.session.check(unsafe {
            self.session
                .api
                .audiocpp_request_set_option(self.handle, key.as_ptr(), value.as_ptr())
        })
    }
}
