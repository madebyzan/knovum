use std::{fs, path::Path};

use sha2::{Digest, Sha256};
use tokio_util::sync::CancellationToken;

use super::super::admission::Priority;
use super::{artifact::read_artifact, validate_identity};
use knovum_inference_contracts::speech_wire::{
    InferenceRequestIdentity, SpeechSynthesis, SpeechSynthesisChunkEvent,
    SpeechSynthesisChunkGranularity,
};

const MAX_AUDIO_BYTES: u64 = 32 * 1024 * 1024;

pub(in crate::ai::local_runtime) struct SynthesisStream {
    pcm: Vec<u8>,
    digest: Sha256,
    next_seq: u64,
    sample_rate: Option<u32>,
    granularity: Option<SpeechSynthesisChunkGranularity>,
}

impl SynthesisStream {
    pub(super) fn new() -> Self {
        Self {
            pcm: Vec::new(),
            digest: Sha256::new(),
            next_seq: 1,
            sample_rate: None,
            granularity: None,
        }
    }
}

pub(crate) struct SynthesizedAudio {
    pub bytes: Vec<u8>,
    pub sample_rate: u32,
    pub sample_count: u64,
    pub sha256: String,
}

pub(crate) type SynthesisChunkCallback<'a> =
    dyn FnMut(u64, u32, u64, &[u8]) -> Result<(), String> + Send + 'a;

pub(crate) struct SynthesisExecution<'a> {
    pub cancellation: &'a CancellationToken,
    pub priority: Priority,
    pub on_chunk: Option<&'a mut SynthesisChunkCallback<'a>>,
}

pub(super) fn finish_synthesis(
    synthesis: SpeechSynthesis,
    work_directory: &Path,
    identity: &InferenceRequestIdentity,
    stream: Option<SynthesisStream>,
) -> Result<SynthesizedAudio, String> {
    validate_identity(
        &synthesis.request_id,
        synthesis.attempt_epoch,
        &synthesis.model_spec_id,
        identity,
    )?;
    let stream = stream.ok_or("invalid_output: synthesis returned no chunk stream")?;
    let byte_length = u64::try_from(stream.pcm.len())
        .map_err(|_| "invalid_output: synthesized audio exceeds this platform")?;
    let sample_rate = stream
        .sample_rate
        .ok_or("invalid_output: synthesis returned no audio chunks")?;
    let digest = hex::encode(stream.digest.finalize());
    if synthesis.byte_length != byte_length
        || synthesis.sha256 != digest
        || synthesis.sample_rate != sample_rate
        || synthesis.channels != 1
        || synthesis.sample_format != "pcm_f32le"
        || synthesis.sample_count == 0
        || synthesis.sample_count.checked_mul(4) != Some(byte_length)
    {
        return Err("invalid_output: synthesized audio summary differs from its chunks".into());
    }
    let attempt_directory = work_directory.join(format!("attempt-{}", identity.request_id));
    fs::remove_dir(&attempt_directory).map_err(|error| format!("invalid_output: {error}"))?;
    // The line is published as the speech it contains, so its stored duration is spoken time.
    let speech = &stream.pcm[super::trim::speech_span(&stream.pcm, sample_rate)?];
    let bytes = wave_from_pcm(speech, sample_rate)?;
    Ok(SynthesizedAudio {
        sha256: hex::encode(Sha256::digest(&bytes)),
        bytes,
        sample_rate,
        sample_count: speech.len() as u64 / 4,
    })
}

fn wave_from_pcm(pcm: &[u8], sample_rate: u32) -> Result<Vec<u8>, String> {
    let data_size = u32::try_from(pcm.len())
        .map_err(|_| "resource_exhausted: synthesized audio exceeds WAV limits")?;
    let riff_size = data_size
        .checked_add(36)
        .ok_or("resource_exhausted: synthesized audio exceeds WAV limits")?;
    let byte_rate = sample_rate
        .checked_mul(4)
        .ok_or("invalid_output: synthesis sample rate is invalid")?;
    let mut output = Vec::with_capacity(pcm.len() + 44);
    output.extend_from_slice(b"RIFF");
    output.extend_from_slice(&riff_size.to_le_bytes());
    output.extend_from_slice(b"WAVEfmt ");
    output.extend_from_slice(&16_u32.to_le_bytes());
    output.extend_from_slice(&3_u16.to_le_bytes());
    output.extend_from_slice(&1_u16.to_le_bytes());
    output.extend_from_slice(&sample_rate.to_le_bytes());
    output.extend_from_slice(&byte_rate.to_le_bytes());
    output.extend_from_slice(&4_u16.to_le_bytes());
    output.extend_from_slice(&32_u16.to_le_bytes());
    output.extend_from_slice(b"data");
    output.extend_from_slice(&data_size.to_le_bytes());
    output.extend_from_slice(pcm);
    Ok(output)
}

pub(super) fn consume_synthesis_chunk(
    stream: &mut SynthesisStream,
    event: &SpeechSynthesisChunkEvent,
    work_directory: &Path,
    request_id: &str,
    attempt_epoch: u64,
    on_chunk: Option<&mut SynthesisChunkCallback<'_>>,
) -> Result<u64, String> {
    if event.request_id != request_id
        || event.attempt_epoch != attempt_epoch
        || event.seq != stream.next_seq
        || event.chunk_ref.media_type != "application/vnd.knovum.pcm-f32le"
        || event.chunk_ref.channels != 1
        || event.chunk_ref.sample_format != "pcm_f32le"
        || event.chunk_ref.sample_rate == 0
        || event.sample_count == 0
        || event.sample_count.checked_mul(4) != Some(event.chunk_ref.byte_length)
        || stream
            .sample_rate
            .is_some_and(|sample_rate| sample_rate != event.chunk_ref.sample_rate)
        || stream
            .granularity
            .is_some_and(|granularity| granularity != event.granularity)
    {
        return Err("invalid_output: synthesis chunk metadata differs".into());
    }
    let aggregate = u64::try_from(stream.pcm.len())
        .ok()
        .and_then(|size| size.checked_add(event.chunk_ref.byte_length))
        .and_then(|size| size.checked_add(44))
        .ok_or("resource_exhausted: synthesized audio size overflow")?;
    if aggregate > MAX_AUDIO_BYTES {
        return Err("resource_exhausted: synthesized audio exceeds its byte limit".into());
    }
    let bytes = read_artifact(
        work_directory,
        request_id,
        &event.chunk_ref.file_name,
        event.chunk_ref.byte_length,
        &event.chunk_ref.sha256,
        MAX_AUDIO_BYTES,
        false,
    )?;
    let preview = float_preview(&bytes)?;
    if let Some(callback) = on_chunk {
        callback(
            event.seq,
            event.chunk_ref.sample_rate,
            event.sample_count,
            &preview,
        )?;
    }
    stream.digest.update(&bytes);
    stream.pcm.extend_from_slice(&bytes);
    stream.sample_rate = Some(event.chunk_ref.sample_rate);
    stream.granularity = Some(event.granularity);
    stream.next_seq += 1;
    Ok(event.chunk_ref.byte_length)
}

fn float_preview(bytes: &[u8]) -> Result<Vec<u8>, String> {
    let mut preview = Vec::with_capacity(bytes.len() / 2);
    for chunk in bytes.chunks_exact(4) {
        let value = f32::from_le_bytes(chunk.try_into().map_err(|_| "Invalid float sample")?);
        if !value.is_finite() {
            return Err("invalid_output: synthesis returned a non-finite sample".into());
        }
        let sample = (value.clamp(-1.0, 1.0) * 32767.0).round() as i16;
        preview.extend_from_slice(&sample.to_le_bytes());
    }
    Ok(preview)
}

#[cfg(test)]
#[path = "tests/stream.rs"]
mod tests;
