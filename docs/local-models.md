# Local AI runtime and model distribution

Knovum separates bundled core media runtimes from on-demand capability resources. Core knowledge features do not require Ollama or another model server.

## Shipped with the signed application

Platform-specific runtime binaries belong to the application release and are never fetched from arbitrary URLs at runtime:

- FFmpeg
- the Rust inference worker with its verified ONNX Runtime, audio.cpp, Sherpa and Whisper libraries
- the complete frozen CPython 3.11.17 Deep Agent distribution and trusted file/link inventory

`pnpm desktop:dev` runs standard uv project sync and Cargo's compiled dependency graph before starting Tauri. CI builds complete application resources on all three desktop targets. Models use the same verified application-owned installation locations in development and release; no individual-file environment overrides exist. Release builds package FFmpeg from `src-tauri/resources/bundled-runtime/<platform>/` into `resources/bundled-runtime/<platform>/`. The inference runtime manifest lists every worker/library/notice file, size and SHA-256. The Agent uses the editable project in development and its bundled frozen inventory in release; it has no on-demand interpreter installation or resource-preparation task. Rust verifies each private subprocess's resources before launch; Vue has no process-launch permission. Feature execution prepares missing models and optional media-import tools through the shared cancellable Task Center. Missing required bundled infrastructure fails visibly.

## Prepared on first use

Resource status queries report media-import tools as unavailable on targets absent from the pinned
manifest without failing the status of other resources. The status retains the unsupported-platform
identity; preparing those tools still fails explicitly. Feature preparation distinguishes an unsupported
build architecture from missing bundled runtime manifests.

A supported web-media import prepares the exact-pinned yt-dlp executable and Deno JavaScript runtime
from the repository-owned manifest. Both are installed under the versioned
`local-resources/tools/` application-data namespace after SHA-256 verification. Concurrent imports
share the same installation, and the Task Center shows preparation progress. Settings reports their
status, but users do not need to understand or manually install them before using the feature.

A feature that runs on a model not downloaded yet says so before it runs — which model, how much is
left to download, and where to follow it — and prepares it when started; see
[AI readiness](ui-system.md#ai-readiness).

## Local model preparation

Model metadata, capability mapping, reference-transcript policy, and device qualification live in
the single declarative `LocalModelManifest` table across
`src-tauri/src/local_resources/manifest.rs` and `src-tauri/src/local_resources/manifest_extra.rs`,
paired with speech/engine limits in `src-tauri/crates/inference-contracts/src/speech_limits.rs`.
Add or adjust local models in those tables rather than scattering duplicate `match` tables across
multiple modules.

Knovum does not download model weights during application installation or first launch. A capability
that needs a missing model prepares it after the user starts that capability and reports the work in
the shared Task Center. The Models settings page lists local models alongside generative provider connections. Local entries show their function, download size, installed bytes, verification state, download progress and cancellation. Qwen3 embeddings and platform-matched transcription are essential; the embedding identity is fixed. Optional models can be removed while idle without deleting generated content. A corrupt essential snapshot can be downloaded again through its existing atomic installer.

Opening or editing a Space checks local embedding readiness before background indexing. Missing
or unverified models leave the index unprepared without starting a download or reporting an indexing
failure. Enabling semantic search or choosing Related Content's preparation action prepares the
verified embedding snapshot explicitly; Related Content then schedules a full Space index.

| Capability                     | Supported models                                                                                                                               |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Text embedding                 | Fixed Qwen3-Embedding-0.6B, Candle F32 last-token pooling                                                                                      |
| Transcription                  | Whisper Tiny / Base / Small (default) / Medium / Large-v3 Turbo / Large-v3 (whisper.cpp); Qwen3-ASR 1.7B Q8_0 / F16 (audio.cpp GGUF)           |
| Speech synthesis and cloning   | MOSS-TTS-Nano (small default); VoxCPM2; IndexTTS2 Q8_0 / F16; Qwen3-TTS 1.7B Q8_0 / BF16, 0.6B Q8_0; Fun-CosyVoice3 0.5B Q8_0 (audio.cpp GGUF) |
| Voice design                   | VoxCPM2 Q8_0 / BF16 / original-precision GGUF                                                                                                  |
| Transcript alignment           | Qwen3 Forced Aligner Q8_0 (default) / F16 GGUF; audio.cpp                                                                                      |
| Speaker recognition            | Sherpa Pyannote 3.0 INT8 (default) / FP32; ERes2Net, CAM++ & ERes2Net Large                                                                    |
| Vocal/accompaniment separation | HTDemucs Q8_0 (default) / F16, audio.cpp GGUF on Metal, Vulkan or CPU                                                                          |
| Image background removal       | BiRefNet Lite (default) / General / Portrait, BEN2 Base, IS-Net Anime; 1024², ONNX Runtime                                                     |
| Image upscaling                | Real-ESRGAN General X4v3 / X4plus, tiled ONNX Runtime                                                                                          |
| Image repair                   | Big LaMa, selected-region ONNX Runtime                                                                                                         |
| Image selection                | MobileSAM (default) / SAM 2.1 Hiera-Tiny, cached ONNX Runtime                                                                                  |
| Relative depth                 | Depth Anything V2 Small UINT8 / F32, ONNX Runtime                                                                                              |
| Text recognition (OCR)         | Fixed PP-OCRv6 small detection + recognition (~31 MB), `oar-ocr` ONNX Runtime                                                                  |

All non-Agent models execute in the Rust worker. Rust uses reqwest for the exact Hugging Face and
ModelScope repository protocols; direct suppliers and archive members retain their frozen hashes.
Downloads validate 206 Content-Range before appending, restart on 200, stream bounded progress and
preserve partial bytes on cancellation. The installer verifies complete snapshots before atomic
publication. No Python Hub SDK, Torch, MLX or inference environment remains.

Whisper tiny/base/small/medium/large-v3-turbo offer official Q8_0 exports; medium, large-v3-turbo
and large-v3 also offer official F16 exports.
All use the separately pinned whisper.cpp Silero 6.2.0 VAD binary, preserving the source timeline.
Silero's public VAD API selects and filters speech regions on the original waveform. Whisper's
state-based decode receives the original offset and duration, so both segment and word timestamps
retain source silence and gaps; no compressed-audio timestamp reconstruction is used.
With VAD enabled, automatic language detection uses the first speech window through the public
Whisper API, so leading silence is excluded from language detection while retaining source offsets.
Detection then holds for the whole request, because Whisper decodes one language per call and was
trained for monolingual speech. Code-switched media is therefore transcribed in the language of its
first speech window, and passages in another language are rendered into that language rather than
their own. Automatic detection remains the default for background and first-pass transcription; explicit media
transcription requests may supply a fixed ISO-639 language code (`LanguagePolicy::Fixed`) from the
Media Knowledge panel to avoid code-switched first-window misdetection.
Word timings combine complete Unicode token pieces. Chinese, Japanese, Thai, Lao, Burmese and
Cantonese retain these units; other languages merge non-space subwords using the upstream
[Whisper tokenizer language policy](https://github.com/openai/whisper/blob/main/whisper/tokenizer.py).
The upstream decoder pads its final window with 30 seconds of zeros. Native timestamps are
validated against that bounded context, then clipped to the source audio. Published word spans
must have positive duration within their segment; untimed punctuation remains in segment text.
Both dictation and media transcription use the bundled inference profile's compute budget. Tiny/Base/Small and
Metal execution allow four times the input duration with a two-minute minimum. Medium and Large-v3 Turbo
allow twenty to forty times the input duration, while Large-v3 CPU
allows 120 times the input duration with a thirty-minute minimum; every profile is capped at six
hours. These are cancellable task deadlines, not quality or performance acceptance thresholds.
Such a budget bounds the execution it names and nothing else. It starts when the worker is holding
the inference slot and ready to receive the request, so waiting behind another capability cannot
consume it, and a worker holds its weights before it accepts any request, so loading them cannot
consume it either. Waiting for the slot is bounded by cancellation alone,
because every holder executes under its own budget and therefore always releases the slot.

Qwen3-ASR 1.7B (Apache-2.0) is an optional audio.cpp transcription engine in Q8_0 and F16. It reuses
the same pinned whisper.cpp Silero 6.2.0 VAD to select speech regions on the original waveform, then
transcribes each region as one segment; audio.cpp splits a long region into its own bounded 30-second
chunks and merges their text, so memory and the generation budget stay flat regardless of source
length. It runs on the probed audio.cpp backend (Metal, Vulkan or CPU). A region carries its text and
source span but no word spans: word timing is left to the separate Qwen3 Forced Aligner stage, so a
Qwen3-ASR transcript has `segment_only` timing until it is aligned. Language detection holds for the
whole request after the first region attributes a language, and the model's language labels are
normalised to ISO codes. Its compute budget allows forty times the input duration for Q8_0 and sixty
times for F16 on CPU, with ten- and fifteen-minute minima, capped at six hours.

Forced alignment and speaker diarization are separate optional speech stages. Neither is required
to complete plain ASR. Qwen3 Forced Aligner is prepared only for a user-selected range no longer
than eight transcript segments or 300 seconds. Settings offers a smaller Q8_0 GGUF model (default)
and the bundled F16 GGUF. Both exports are fixed at
`audio-cpp/audio.cpp-gguf` revision `09fe073ba154561f4474162e8bd4ab233a848eca`.
Q8_0 weighs 1,129,966,496 bytes and F16 weighs 1,840,097,696 bytes; the catalog also owns
model-license evidence. The original HF file set cannot satisfy this supplier's required generation
configuration, so it is replaced completely. No fabricated sidecars, model-spec overrides or old
checkpoint readers exist. Public audio.cpp C APIs own loading, session execution and alignment.
Supported Metal/Vulkan devices are selected before inference after capacity checks; CPU is the
explicit profile on machines without an admitted accelerator. Execution failures remain errors.
Each durable alignment request freezes a model specification independent of its execution device.
Host memory admission and worker verification use the execution identity defined by
`inference-contracts`; obsolete execution profiles are rejected.
Retries use that specification; transcript provenance retains the selected model and upstream revision.
The synchronous audio.cpp C API owns one session per worker and does not expose an inference abort hook.
Cancellation is checked before/after inference and between segments; the host's existing bounded
worker shutdown terminates a call that does not settle. No additional cancellation protocol is simulated.
Alignment writes stable word or character units against the selected transcript revision; partial
results remain visible, while a manual edit invalidates timing only for the edited segment.
The locked aligner profile covers Chinese, English, Cantonese, French, German,
Italian, Portuguese, Russian and Spanish. Japanese and Korean require optional
upstream tokenizers absent from this reviewed runtime and return
`unsupported_language`. Prepared PCM16 WAV samples are validated in Rust and passed to the audio.cpp supplier as finite float samples.

Speaker diarization offers official Sherpa-ONNX Pyannote 3.0 segmentation exports paired with 3D-Speaker
embeddings: Pyannote INT8 + ERes2Net base (default), Pyannote FP32 + ERes2Net base, Pyannote INT8 + CAM++
(fast lightweight profile), and Pyannote FP32 + ERes2Net Large (high-precision embedding). Weights and
MIT/Apache-2.0 notices are pinned in the catalog. The Rust-owned catalog fixes each
upstream revision, path, size and SHA-256;
verified staging is atomically published. Downloads require no token, account, manual model import
or terms form. No external configuration enters the worker. The node action and Settings model
entry share the same cancellable capability preparation request and inference runtime inventory.

Diarization is bounded to two hours of mono 16 kHz PCM16 WAV. The user may leave the speaker count
automatic or provide one exact known count from 1 through 32. Sherpa clustering does not expose
arbitrary minimum/maximum constraints; the product does not simulate them. Existing durable job
columns retain the automatic/exact-count invariant. Target-platform acceptance must measure automatic
speaker-count and turn quality; a successful known-count sample does not qualify automatic counting.
Source separation runs Meta's Hybrid Transformer Demucs (HTDemucs, MIT) as the audio.cpp GGUF
export, Q8_0 by default or F16, on the GPU backend the bundled audio.cpp library reports (Metal,
Vulkan) or the CPU. Rust converts the source to 44.1 kHz stereo PCM; the worker streams it through
the model in one-minute blocks that overlap their neighbours by four seconds on each side and
cross-fades every seam linearly, so memory does not grow with the source and no block edge is
audible. HTDemucs estimates drums, bass, other and vocals; the background is the sum of every stem
but vocals, which is Demucs' own two-stem definition. One request accepts up to six hours — the
most a stereo 16-bit WAV stem holds at 44.1 kHz (`speech_wire::SEPARATION_MAX_DURATION_MS`) — and
a longer source is refused, never truncated. Both stems are checked against the exact source
sample timeline before publication.
Spleeter, the previous engine, is retired: a stored choice of it resolves to HTDemucs, and a
separation it produced keeps its recorded model identity.
The model separates vocals and accompaniment; it does not establish that spoken dialogue was fully
removed or that every environmental sound was preserved. The candidate therefore remains unusable
as a video background until the user auditions and explicitly accepts it.

Every local model file has a pinned revision, size and SHA-256. The embedding snapshot includes the Sentence Transformers module and last-token pooling configuration, not just weights and tokenizer. Installation uses a temporary file, streams real byte progress into the shared Task Center, verifies the checksum, and only then atomically activates the model.
Candle 0.11 owns Qwen3 execution and tokenizers owns tokenization. Knovum applies the frozen query
instruction, document input, last-token selection and L2 normalization. The identity is
`qwen3-embedding-0.6b:candle-0.11-f32-lasttoken-v2`; persisted indexes with an older identity
are rejected and rebuilt explicitly. Inputs are limited to 32 texts and 2,048 tokens; output is
1,024 finite normalized dimensions.
Installed weights live under the `local-resources/models/` application-data namespace.

## Runtime ownership

Rust verifies resources and freezes the engine, model, device, owner, attempt, audio identity and
execution budget before starting a private worker. Workers load verified snapshots offline, return
validated results or request-scoped artifacts, and cannot write the Knowledge database or vector
index.
Process admission, resident-memory checks, idle reuse, cancellation and publication are defined in
[system-architecture.md](system-architecture.md); corresponding-source and license approval remains a
[release requirement](release.md). Ollama is an optional generative provider, not an embedding or ASR dependency.

A worker is initialized with one capability and the one model that capability loads. The
initialization message names that model once: its capability determines every graph inside it,
except for the image capabilities that admit more than one frozen variant, which also name the
variant the host prepared. A worker therefore never infers what it is from which of several
optional paths happens to be set, and no capability can be handed another capability's snapshot.

Every capability reaches that worker through one lease on the single inference slot. The lease owns
admission order, the compatibility check that decides whether the resident worker is reused or
replaced, the dispatch of the one method its capability answers, the notifications that method may
publish, the grace an interrupted worker is given to abandon its request, and the reclamation of an
idle worker. A caller decides what it asks for and validates what it got; it cannot leave a
half-cancelled worker in the slot, because it never cancels or terminates one itself.

Byte verification of a cold start happens once per byte, at the side responsible for it. The host
hashes the image it is about to execute, because a worker cannot verify the bytes it is already
running; a packaged build executes a pinned inventory member, while a development build executes
the Cargo artifact no inventory pins. The worker hashes every library before it loads one, which is
both the only place that cost is unavoidable and the only process whose check cannot be invalidated
between the verification and the load. Resolving the runtime for its identity verifies the supplied
inventory against the one this build was qualified against and nothing else, so no caller rehashes
anything on the way to a worker.

Each of those two phases is bounded by the bytes that phase reads, at a throughput floor far below
any supported disk, plus one allowance for the work that is not proportional to bytes. A worker
loads the snapshot it was initialized for while it initializes, so those bytes belong to that phase
too: an engine is never half-built, and no request pays for a load it did not ask for. The host
derives that value where both the verified runtime and the measured snapshot are known and sends it
to the worker, so both sides bound that phase with the same number rather than enforcing two
budgets only one of them knows about. The GPU backend probe is bounded the same way, because it
hashes the same inventory and loads one library without loading a model.

Requests carry a relative execution budget rather than an absolute deadline. Only the executor
knows when the work it bounds began, and a budget measured from arrival cannot be consumed by a
suspended machine, an adjusted clock, or time the request spent queueing.

## Generative AI and privacy

Knowledge indexing runs locally using the private Qwen3 worker. Vector embeddings and extracted chunk texts do not leave the machine. Grounded answering sends only the explicit prompt plus bounded relevant text context when cloud generative AI is configured. Source files and media binaries are not uploaded by these paths.

Summary and Chapters are optional generative media insights. A transcript is persisted locally before any generative step, so transcription remains useful when Builtin Agent AI is disabled.

## Device selection

GPU preference is application policy. A GPU path must be supported by the selected engine and
managed runtime, available on the device, and satisfy the execution profile's resource budget.
CPU is selected only when no usable supported GPU path exists. A GPU inference failure is surfaced;
the application does not retry that request on CPU or switch models. Users do not choose dependency
packages or implementation backends.

Qwen3 uses Candle Metal on Apple Silicon and CPU on Intel macOS and Windows. Whisper uses
Metal on Apple Silicon and CPU on the other targets. Images, Sherpa and MOSS use explicit CPU
profiles with bounded threads. audio.cpp alignment and VoxCPM2 use its public C device
probe, admitted Metal/Vulkan capacity and portable CPU dispatch. CUDA is not shipped or advertised.
Backend probing runs in a separate verified inference worker process; it does not load Python or Torch.
Windows Vulkan remains subject to real hardware qualification. No request retries on another device.

## Hardware guidance

- Preset speech and the smaller local models retain the ordinary supported-target acceptance matrix.
- VoxCPM2 is optional and was qualified on machines with at least 32 GiB of memory. The frozen CPU profile reserves a 16 GiB peak; Metal currently reserves 24 GiB pending target qualification. These conservative bounds are qualification gates, not measured claims for every platform.
- Memory is decided in exactly two places, and a model is never special-cased outside them.
  **What the machine should have** is declared per model in `local_resources::model_metadata` as
  `LocalModelMemory`: `Any` for a model that stays within the ordinary application budget, or
  `QualifiedOnGib` for the size a model was actually qualified against. There is no default, so a
  larger model added later cannot reach the catalogue without answering. The catalogue turns that
  declaration into an advisory shown only to a smaller machine; an unmeasurable machine gets no
  advisory, because we do not tell someone their computer is too small when we failed to measure it.
  **What a run needs** is declared per execution profile in the memory manifest of
  `ai::local_runtime::device_profiles`, whose fallthrough rejects any profile without one, and it is
  enforced once by `admission::reserve_memory` against the peak plus application headroom and the
  memory free at that moment.
- A hardware figure is advice, never permission. Downloading, selecting and keeping a model are
  never refused for memory: a download spends disk, and a machine can be upgraded. Only starting a
  run is refused, by admission, with the actual numbers — because that is the difference between a
  clear message and a thrashing desktop.
- "Physical memory" always means the memory the operating system can allocate, never the installed size printed on the module. Windows reports those as two different numbers — firmware-reserved RAM is counted as installed but can never hold a model — so `local_resources::system_memory` reads `GlobalMemoryStatusEx` for both the total and the available figure, and `GetPhysicallyInstalledSystemMemory` is deliberately unused.
- Both alignment profiles currently reserve 6 GiB of host memory and qualify GPU capacity before
  worker startup. This is a conservative admission bound; target qualification must raise it if a
  supported input exceeds it. A smaller download is not a claim of measured peak memory or speed.
- Discrete GPU: optional for Knovum's core knowledge runtime.
- Target-platform latency, peak memory and output-quality acceptance remain required on macOS arm64, macOS x64 and Windows x64.

## Model selection and identity

The Rust resource catalog owns model groups, defaults, supported operations, immutable revisions,
file sizes and hashes. Settings groups its entries by knowledge, audio and image capabilities; it
shows effect/hardware guidance, download and installed size, verification, progress, cancellation
and idle removal. The UI does not maintain another model allowlist or package selector.

Each selectable capability has an independent strict v1 preference. Starting a capability with
several verified downloads offers a choice preselected with that preference; one verified download
runs without asking. A new request resolves its model once and persists the selected model in the
durable request/configuration or derivation engine.
Preparation, admission, worker identity, render caches, retries, provenance and package restore use
that frozen identity. Changing defaults affects new work only. Existing voices, projects, queued
requests and accepted outputs retain their model. Removing an idle optional snapshot preserves its
preference; its next use prepares the same snapshot. A stored row missing a required model identity
fails explicitly rather than guessing one, and the migration that introduced the identity is what
fills it in. Qwen vectors are fixed by the stored index.

`inference-contracts::execution_profile` is the only definition of a bundled-runtime execution profile
identity. The host builds the profile it admits memory for from that module, and the worker rebuilds
its expectation from the same functions, so a revision bump cannot leave one side producing an
identity the other rejects. No capability repeats the identity as a literal.

Background removal offers five 1024² models, every one under a licence that permits commercial use
and downloaded from its author's or the ONNX community's own repository: BiRefNet Lite (default),
BiRefNet General and BiRefNet Portrait (MIT), BEN2 Base (MIT) and IS-Net Anime (SkyTNT, Apache-2.0).
Bria's RMBG models are not offered: their weights are licensed for non-commercial use only and
gated behind an account. A persisted selection of a retired model (U²-Net, RMBG-1.4, RMBG-2.0,
IS-Net DIS, Spleeter) resolves to the default. HTDemucs Q8_0/F16 snapshots (weights plus the Demucs
MIT licence) are 61,941,855 / 84,060,255 bytes and share the exact source timeline and automatic
two-node derivation contract. A precision choice changes the model rather than the operation or its
publication semantics.

Speaker variants use the shared snapshot installer, preparation, leases and removal path. Their
public sources need no account or import. The supported clustering controls follow the
[Sherpa diarization API](https://k2-fsa.github.io/sherpa/onnx/speaker-diarization/index.html).
Full precision is not a promise of better automatic speaker counts on every recording.

Reusable voices are application-wide immutable assets, exposed by Settings through application composition.
Every Space can pin their revisions without copying or assigning them to a Space.
Audio/video nodes own transcription, alignment, speaker recognition, separation and reference-voice
creation; text nodes own speech/audiobooks, and video nodes own dubbing. Operation/project and
asset-review contracts belong to [spaces.md](spaces.md). Download presentation belongs to
[ui-system.md](ui-system.md), and task lifetime to [system-architecture.md](system-architecture.md#long-running-work-and-task-center).

## Voice identity and delivery instructions

Text reading, audiobook paragraphs and video dubbing share the same immutable voice revisions.
VoxCPM2 offers the original 4,960,735,429-byte snapshot, a 4,960,735,429-byte BF16 snapshot, and a 2,955,019,717-byte Q8_0 snapshot;
cloning and design use the explicitly selected model, frozen before a task is created.
A smaller download does not establish a lower process/GPU peak; the Q8 profile retains the
qualified resource budget until hardware measurement supports a narrower one.

For a VoxCPM2 reference voice without an exact transcript, a paragraph can include an optional
delivery instruction of 1–500 characters. The same instruction is used in audition and final
generation, saved in the project revision, included in the render digest and preserved by Space
export/import. Its effect depends on the reference voice and language; it is not a graded emotion
control. MOSS presets, exact-transcript clones and saved designed voices do not expose this control.
The backend reports instruction support explicitly; the UI does not infer engine compatibility.

A reference recording with its exact transcript is cloned by continuation — VoxCPM2's "ultimate
cloning": the recording is both the continuation prompt and the voice reference, so the new line
carries every nuance of the reference. Style guidance and delivery instructions apply only to a
recording cloned without its transcript.

First-time voice design passes the description without a reference transcript. Once a designed
candidate is selected, its immutable recording and matching text form the reference for exact
cloning. The design description remains provenance, rather than being reapplied during generation.
This preserves the selected voice identity. See the [pinned official VoxCPM2 model card](https://huggingface.co/openbmb/VoxCPM2/resolve/32279effe8c19989596f05d353d1447f51d9e915/README.md).

### Cloning an original speaker

A clone of a film or video speaker must not carry its soundtrack. **Isolate voice** (on by default,
`VoiceCandidateSource::Reference.isolateVoice`) separates the selected clip with the chosen
separation model through the same pipeline as a dub's background
(`source_separation/separate.rs`) and freezes the vocals, conformed to the reference format, as
the candidate's reference (`voice_candidates/source_snapshot.rs::isolate`). The transcript review
still reads the selection as recorded; the frozen reference — and so every render — is the voice.

When the node's current transcript tells speakers apart, the clone bar offers each speaker as a
one-click selection (`speech/speaker-references.ts`): their longest uninterrupted turn — their own
consecutive segments, no one else between, no pause beyond a dialogue pause — cut at a segment
boundary to the model's maximum reference length. Speakers who never speak five seconds on end are
not offered.

### Publishing the dubbed video

The picture is never re-encoded when MP4 can carry it (`video_publication/video_mux.rs::Picture`,
one probe of the source's codec via `media::ffmpeg::video_codec`): H.264, AV1, VP9 and MPEG-4 are
copied; HEVC is copied under the `hvc1` sample-entry tag, because FFmpeg's default `hev1` is
refused by QuickTime, Safari and iOS; a codec MP4 cannot hold (ProRes, DNxHD, …) is encoded to
H.264 with the video editor's settings instead of failing the dub.

### Cloning families

IndexTTS2, Qwen3-TTS (Base) and Fun-CosyVoice3 clone a reference recording of 5–15 seconds through
the audio.cpp C ABI (`inference-worker/src/speech/cloning.rs`), from one pinned GGUF of
`audio-cpp/audio.cpp-gguf` beside its upstream licence (IndexTTS2: bilibili model licence;
Qwen3-TTS and CosyVoice: Apache-2.0). Each GGUF embeds its configuration and tokenizer. Output is
resampled once to 48 kHz; every voice revision renders at 48 kHz and normal speed.

| Family         | Transcript                                          | Delivery instruction | Duration     |
| -------------- | --------------------------------------------------- | -------------------- | ------------ |
| IndexTTS2      | not used (clones from the recording)                | emotion text         | controlled   |
| Qwen3-TTS      | optional; with it, in-context cloning, else timbre  | none                 | its own pace |
| Fun-CosyVoice3 | optional; with it `zero_shot`, else `cross_lingual` | `instruct` template  | its own pace |

The engine table lives in `speech_wire::SpeechSynthesisEngine` (`accepts_style`,
`controls_duration`, `max_reference_duration_ms`); the stored-revision admission rule is one
function, `spaces/speech_studio/execution/voice.rs::admit`, used by production and by project
validation alike; `delivery_instruction::supports` derives the library's instruction flag.

**Fitting a dub line to its window** (`run_execution/segment/synthesis.rs`, `DurationFit`): an
engine that controls duration renders the line naturally once and, if it overruns, renders it
again at `window / spoken` of its natural length (never below `MIN_DURATION_SCALE` = 0.75 — below
that the model itself sounds rushed). Every other engine spends three takes over derived seeds and
keeps the first that fits, else the shortest. Whatever still overruns is time-compressed by the mix
(at most 1.25×) and then delays the next line — speech is never truncated. Both strategies are
part of the cached render identity (`durationFit.minimumScale` vs `durationFit.takes`).

## Image inference snapshots

Image resources use the same snapshot installer, verification, preparation task, leases and removal
owner as speech models. The catalog adds independent defaults for `imageUpscaling`, `imageInpainting`,
`imageSelection` and `imageDepth`; background removal and layer saliency use `imageSegmentation`.
Selections are strict current v1 preferences, not an arbitrary model-import mechanism.

| Capability         | Catalog variants                     | Frozen inference contract                                                                                                                                                                                                      |
| ------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Upscaling          | Real-ESRGAN General x4v3 / x4plus    | Release v0.62.2 graph plus external weights; CPU float32, fixed 128px tiles (core 108, context 10 as in the reference `tile_pad`), [0, 1] float input, [0, 1] float output quantized with ties-to-even to uint8 RGB, native 4× |
| Mask repair        | Big LaMa (Carve ONNX export)         | fp32, image 0–1 + hole mask; one 512² window per group of holes whose context overlaps, so distant holes keep their own scale; [0, 255] float output rounded to uint8 RGB, feathered over one pixel per resampled pixel        |
| Smart selection    | MobileSAM                            | Frozen samexporter encoder + decoder (Apache-2.0); aspect-preserving 1024 long-edge encoder on raw RGB 0–255; logits resampled bilinearly to the source, published as sigmoid coverage                                         |
| Smart selection    | SAM 2.1 Hiera-Tiny                   | Frozen samexporter encoder + decoder (Apache-2.0); stretch 1024² ImageNet-normalized encoder, best of three candidate masks by IoU; logits resampled bilinearly, published as sigmoid coverage                                 |
| Relative depth     | Depth Anything V2 Small FP32 / UINT8 | Frozen ONNX conversion and processor; ImageNet-normalized RGB, dimensions divisible by 14, relative inverse depth stretched to [0, 1]                                                                                          |
| Background removal | BiRefNet Lite / General / Portrait   | onnx-community exports (MIT); stretch 1024², ImageNet mean/std; graph ends in a convolution, so its output is logits read through a sigmoid                                                                                    |
| Background removal | BEN2 Base                            | PramaLLC's own export (MIT); stretch 1024², [0, 1] input without standardization; graph ends in a sigmoid, output is coverage                                                                                                  |
| Background removal | IS-Net Anime                         | SkyTNT anime-segmentation (Apache-2.0); letterboxed 1024² on black, [0, 1] input; graph ends in a sigmoid, output is coverage                                                                                                  |

Every background-removal model is one row of `local_resources/models/catalog/segmentation.rs`:
source, file, digest, input placement, standardization, output reading and the worker peak admission
reserves for it (the models share one execution profile but differ several-fold in memory). The worker runs the graph
and returns its output untouched; the host reads coverage from it exactly as the model's author does
(sigmoid for logits, the value itself for probabilities — never a min-max stretch, which turns a
confident subject translucent and an empty image into a full one), crops the letterbox, and resamples
it bilinearly to the source in floating point. `images::cut_out` then lifts the subject: coverage
becomes alpha and every soft edge gets the subject's own colour from Blur-Fusion foreground
estimation (Forte & Pitié, ICIP 2021), so no halo of the original backdrop travels with the cut-out.
Selection extraction uses the same `cut_out` over SAM's soft coverage; removing a selection repaints
everything inside the decoder's boundary grown by the same rim layer splitting uses
(`regions::removal_holes`).

Layer splitting reuses these capabilities rather than adding a model, and every pass runs the
model selected for its capability — the choice made in Settings is the model that splits:
`imageSegmentation` proposes where the subjects are, `imageSelection` turns the proposals into
disjoint subject masks, `imageDepth` orders the stack from far to near, and `imageInpainting`
completes the backdrop the subjects covered. Before any pixel is cut the masks are refined: a
fragment smaller than 5% of its layer's largest part is a stray the decoder painted elsewhere and
returns to the backdrop, an unassigned pinhole under 1% of its layer is filled, the salient layer
takes saliency's soft coverage only inside an edge band (inside, it stays solid), and completion
paints each subject grown by a rim so no ghost outline of a lifted subject is continued into the
backdrop. Layer splitting is a reading of depth only: a sheet of stickers laid side by side is not a
stack, and is sliced by `slice-sticker-sheet`, which needs no model.

A split can only contain objects that were prompted, and the worker encodes the source once and
reuses that embedding, so one extra prompt costs one decoder pass over a 192px probe rather than
another encode. Prompts are therefore spent to the shared `MAX_DISCOVERY_SEEDS` ceiling and in two
kinds. Subject prompts take the connected components of the saliency field, one per component,
which keeps two neighbouring subjects apart and one wide subject together. Exploratory prompts
cover the cells saliency left empty, because segmentation reports a single foreground and the
secondary objects of a scene — a second vehicle, an object behind the subject — score below the
subject threshold and would otherwise never be asked about. The worker's own score, stability and
area filters reject the prompts that land on flat sky or wall and its overlap election drops the
duplicates, so exploration is paid for in decoder passes rather than in false layers.

The resource catalog is authoritative for immutable URLs, exact hashes, file sets and bytes. Every
snapshot includes its license; depth also includes its processor and conversion model card.
Real-ESRGAN and SAM installation verify the compressed archive and every extracted member;
transfer size is distinct from installed size. Complete multi-file snapshots are required before use.
The capability specification incorporates the complete snapshot digest. The sealed inference runtime and its
existing ONNX Runtime 1.22.1 are reused; no Torch training dependency or second download service is added.

Initial CPU admission reservations are conservative guards, not measured performance claims.
Upscaling admits at most 4,194,304 rendered source pixels and a 4096px side; inference uses 128px
context tiles and publishes the requested 2K/4K/8K image. Repair/selection/depth admit at most
16,777,216 rendered source pixels. The existing image renderer also bounds original sides at 10,000px.
Selection sends the full source and the SAM encoders run inside their own 1024px frame; depth
uses its pinned processor with at most 1,048,576 normalized pixels. Output tensors are bounded at
256 MiB, canonical PNG assets at 64 MiB. Qualification must measure the actual selected model,
compiled runtime inventory, latency, cancellation and peak memory on every supported target.

BiRefNet Lite (General) and IS-Net (DIS5K) are qualified and installed under frozen inference contracts
with MIT redistribution rights from onnx-community and rembg respectively. BiRefNet Lite is the default
`imageSegmentation` model, delivering 1024x1024 high-resolution edge accuracy. Mask repair is
Big LaMa; smart selection is MobileSAM (default) with SAM 2.1 Hiera-Tiny as the quality choice,
both Apache-2.0 samexporter ONNX exports pinned by revision.

### Historical Python reference evidence — 2026-10-10

The `migan`, `efficientSamTi` and `efficientSamS` rows below record the retired lineup; the current
catalog ships Big LaMa, MobileSAM and SAM 2.1 Hiera-Tiny, which require their own qualification
measurements.

Seven frozen graphs were loaded and inferred through their source adapters with the installed
macOS x64 historical Python LightInference ONNX Runtime 1.22.1, CPU provider, four intra-op threads and
one inter-op thread. Development generation directory:
`ba6b3ec1862d5a16bbfcef32a574ae77f772c9d07d9d6a72a91cf7231b827b1c`.
The runtime manifest digest used by initialization is
`79d2ff3a97602d7ff871c8d1f45c734a90b1066cc83dd970b3c22ff1a40e8567`.
This is source-adapter evidence against the managed native libraries, not rebuilt-worker or
cross-platform release qualification. The 128×96 RGB fixture is the public-domain
[NASA astronaut photograph supplied by scikit-image](https://scikit-image.org/docs/0.25.2/api/skimage.data.html#skimage.data.astronaut),
whose downloaded PNG SHA-256 is
`88431cd9653ccd539741b555fb0a46b61558b301d4110412b5bc28b5e3ea6cb5`.
Depth used a 518×392 normalized input derived from the same photograph. Results from this
single photograph establish execution and tensor behavior, not general visual quality.

| Variant                     | Load (s) | First inference (s) | Warm inference (s) | Process peak RSS (MiB) |
| --------------------------- | -------- | ------------------- | ------------------ | ---------------------- |
| `realEsrganGeneralX4v3`     | 0.36     | 3.63                | 4.12               | 107.7                  |
| `realEsrganX4plus`          | 2.41     | 41.45               | 34.87              | 570.3                  |
| `migan`                     | 1.47     | 3.08                | 2.85               | 981.6                  |
| `efficientSamTi`            | 5.65     | 11.31               | 0.53               | 726.7                  |
| `efficientSamS`             | 6.73     | 20.17               | 0.19               | 1351.5                 |
| `depthAnythingV2Small`      | 3.43     | 3.05                | 3.04               | 436.4                  |
| `depthAnythingV2SmallUint8` | 1.98     | 2.86                | 2.74               | 330.2                  |

Outputs had the expected shapes/dtypes and finite values; repeated inference was byte-identical.
MI-GAN preserved all RGB bytes outside the selected area. Pre-cancelled calls rejected execution;
in-flight cancellation latency still needs compiled-worker qualification. The UINT8 depth output
had a 0.99957 correlation and 0.00649 mean absolute difference against normalized FP32 depth
on this fixture. The signed INT8 graph was rejected by ORT 1.22.1 because its ConvInteger kernel
was unsupported; it is excluded rather than retried through another runtime or model.
The UINT8 graph SHA-256 is
`fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d`.

Release evidence remains required for macOS arm64 and Windows x64, the multi-category image
corpus, maximum admitted sizes, tile boundaries, in-flight cancellation, packaged-worker identity,
and desktop interaction screenshots. Depth-based background blur is withheld until depth-edge
quality is established. These outstanding checks must not be described as passing.

### Debug Worker protocol evidence — 2026-10-11

All seven variants also ran through the isolated debug-source Worker using the managed interpreter,
real initialization/compute/health/cancel RPC and the manifest identity above. Repeated outputs were
byte-identical, and corrupted input digests were rejected. The following timings were captured while
other development and verification work used the device; they establish protocol behavior, not a
controlled performance profile. RSS is the health observation after inference, not peak memory.
The smoke session specification was test-owned; this is not packaged-worker release qualification.

| Variant                     | Initialize (s) | Warm (s) | Observed RSS (MiB) | Cancel (s) | Cancellation outcome |
| --------------------------- | -------------- | -------- | ------------------ | ---------- | -------------------- |
| `realEsrganGeneralX4v3`     | 3.44           | 2.98     | 105.5              | 0.64       | cooperative          |
| `realEsrganX4plus`          | 2.31           | 66.60    | 579.6              | 5.18       | bounded termination  |
| `migan`                     | 8.71           | 5.81     | 993.3              | 4.56       | cooperative          |
| `efficientSamTi`            | 7.53           | 0.44     | 746.9              | 5.22       | bounded termination  |
| `efficientSamS`             | 8.53           | 0.47     | 1283.7             | 5.39       | bounded termination  |
| `depthAnythingV2Small`      | 5.67           | 4.58     | 446.8              | 4.19       | cooperative          |
| `depthAnythingV2SmallUint8` | 5.57           | 1.22     | 338.3              | 0.83       | cooperative          |

Cancellation was sent during active inference. Native ONNX calls cannot be interrupted directly;
SAM encoding and x4plus exceeded the five-second acknowledgement window in this run and needed
worker termination. The measured termination time includes process exit after that window. No result
from a cancelled invocation is published; the next request starts a fresh worker through the existing
lifecycle. Full maximum-size and supported-platform acceptance remains required.

### Image qualification evidence

Use actual candidate outputs and reviewed measurements rather than a repository scoring suite.
Record each target's model specification, snapshot digest, execution configuration, worker/runtime
digests and device, and freeze load/warm/RSS/cancellation limits before capturing results.
Every model profile must cover hair, product edges, transparency, text, anime, repeated textures,
large selections, thin images and EXIF orientation. Background removal and layer segmentation
consume canonical rendered PNGs from the engine where EXIF orientation has already been applied
at render time; unrendered external JPEGs are rejected at the boundary. Retain source/license, original bytes, operation
grid and selection mask with hashes so the execution can be reproduced.

Upscaling must return native 4× RGB, repair must change nothing beyond its holes and their feather,
selection coverage must be soft at the edge and solid inside, and depth must be finite, nonconstant
and normalized. Review edges, alpha composition and
tile seams visually with named notes; numeric validity alone does not establish visual quality.
Measure cancellation during active inference separately from rejecting a pre-cancelled request.
Missing model execution, reference-only runs or missing reviews cannot qualify a release; synthetic
unit fixtures remain tests. Adapter smoke does not replace full supported-platform acceptance.
