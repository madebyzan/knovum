use super::{AudioView, Session, Word};
use crate::speech::ffi::audio::audiocpp_result;
use std::{
    ffi::{c_char, CStr},
    ptr,
};

pub(in crate::speech) struct Output<'a> {
    session: &'a Session,
    handle: *mut audiocpp_result,
}

impl Drop for Output<'_> {
    fn drop(&mut self) {
        unsafe { self.session.api.audiocpp_result_free(self.handle) }
    }
}

impl<'a> Output<'a> {
    pub(super) fn new(session: &'a Session, handle: *mut audiocpp_result) -> Self {
        Self { session, handle }
    }

    /// The transcript a recognition task produced, beside its detected or requested language
    /// label. An empty language means the model found no speech to attribute a language to.
    pub(in crate::speech) fn transcript(&self) -> Result<(String, String), String> {
        let mut text = ptr::null();
        let mut language = ptr::null();
        self.session.check(unsafe {
            self.session
                .api
                .audiocpp_result_text(self.handle, &mut text, &mut language)
        })?;
        Ok((self.text(text)?, self.text(language)?))
    }

    pub(in crate::speech) fn words(&self) -> Result<Vec<Word>, String> {
        let api = &self.session.api;
        let count = unsafe { api.audiocpp_result_word_count(self.handle) };
        let mut words = Vec::with_capacity(count);
        for index in 0..count {
            let mut text = ptr::null();
            let (mut start, mut end) = (0_i64, 0_i64);
            self.session.check(unsafe {
                api.audiocpp_result_word(
                    self.handle,
                    index,
                    &mut text,
                    &mut start,
                    &mut end,
                    ptr::null_mut(),
                )
            })?;
            if start < 0 || end <= start {
                return Err(self.invalid("a word timeline is invalid"));
            }
            words.push(Word {
                text: self.text(text)?,
                start: start as u64,
                end: end as u64,
            });
        }
        Ok(words)
    }

    /// The single audio stream a synthesis produced.
    pub(in crate::speech) fn audio(&self) -> Result<AudioView<'_>, String> {
        let mut samples = ptr::null();
        let (mut frames, mut rate, mut channels) = (0_usize, 0_i32, 0_i32);
        self.session.check(unsafe {
            self.session.api.audiocpp_result_audio(
                self.handle,
                &mut samples,
                &mut frames,
                &mut rate,
                &mut channels,
            )
        })?;
        self.view(samples, frames, rate, channels)
    }

    /// Every named stream a multi-output task produced, such as separated stems.
    pub(in crate::speech) fn named_audio(&self) -> Result<Vec<(String, AudioView<'_>)>, String> {
        let api = &self.session.api;
        let count = unsafe { api.audiocpp_result_named_audio_count(self.handle) };
        let mut streams = Vec::with_capacity(count);
        for index in 0..count {
            let (mut id, mut samples) = (ptr::null(), ptr::null());
            let (mut frames, mut rate, mut channels) = (0_usize, 0_i32, 0_i32);
            self.session.check(unsafe {
                api.audiocpp_result_named_audio(
                    self.handle,
                    index,
                    &mut id,
                    &mut samples,
                    &mut frames,
                    &mut rate,
                    &mut channels,
                )
            })?;
            streams.push((self.text(id)?, self.view(samples, frames, rate, channels)?));
        }
        Ok(streams)
    }

    fn view(
        &self,
        samples: *const f32,
        frames: usize,
        rate: i32,
        channels: i32,
    ) -> Result<AudioView<'_>, String> {
        let (Ok(sample_rate), Ok(channels)) = (u32::try_from(rate), u16::try_from(channels)) else {
            return Err(self.invalid("an audio format is invalid"));
        };
        let length = frames.checked_mul(usize::from(channels));
        let (Some(length), false) = (length, samples.is_null()) else {
            return Err(self.invalid("an audio stream is absent"));
        };
        if sample_rate == 0 || channels == 0 || frames == 0 {
            return Err(self.invalid("an audio stream is empty"));
        }
        // Borrowed from the result, which this view cannot outlive.
        let samples = unsafe { std::slice::from_raw_parts(samples, length) };
        if samples.iter().any(|sample| !sample.is_finite()) {
            return Err(self.invalid("an audio stream is not finite"));
        }
        Ok(AudioView {
            samples,
            sample_rate,
            channels,
        })
    }

    fn text(&self, text: *const c_char) -> Result<String, String> {
        if text.is_null() {
            return Err(self.invalid("a text is absent"));
        }
        unsafe { CStr::from_ptr(text) }
            .to_str()
            .map(str::to_owned)
            .map_err(|_| self.invalid("a text is not UTF-8"))
    }

    fn invalid(&self, detail: &str) -> String {
        format!("invalid_output: audio.cpp result {detail}")
    }
}
