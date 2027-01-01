# On-Device AI Capabilities

Knovum runs core speech, voice, embedding, vision, and OCR capabilities directly on your device inside an isolated `inference-worker` subprocess with zero access to your secrets vault.

Models are downloaded on demand the first time a feature is used, verified against pinned SHA-256 digests, and can be removed at any time in **Settings**. None of the capabilities below require an AI account, Ollama, or an external model server.

## Capability & runtime catalog

| Capability | Models | Runtime |
| :--- | :--- | :--- |
| Speech transcription | Whisper (default) / Qwen3-ASR 1.7B + Silero VAD | `whisper.cpp` / `audio.cpp` |
| Speaker diarization | Pyannote 3.0 + ERes2Net | `sherpa-onnx` |
| Vocal / accompaniment separation | HTDemucs | `audio.cpp` |
| Speech synthesis, voice cloning & design | MOSS-TTS-Nano, VoxCPM2, IndexTTS2, Qwen3-TTS, Fun-CosyVoice3 | `audio.cpp` |
| Word-level transcript alignment | Qwen3 Forced Aligner | `audio.cpp` |
| Semantic-search embeddings (permanently local-only) | Qwen3-Embedding-0.6B | Candle + LanceDB |
| Background removal | BiRefNet, BEN2, IS-Net Anime | ONNX Runtime |
| Image upscaling | Real-ESRGAN | ONNX Runtime |
| Inpainting / repair | Big LaMa | ONNX Runtime |
| Smart selection | MobileSAM, SAM 2.1 Hiera-Tiny | ONNX Runtime |
| Relative depth | Depth Anything V2 | ONNX Runtime |
| Text recognition (scans & screenshots) | PP-OCRv6 small | ONNX Runtime |

## Hardware acceleration

- Embeddings and speech transcription use **Metal** acceleration on Apple Silicon.
- Supported macOS (`aarch64`, `x64`) and Windows (`x64`) builds ship with precompiled `knovum-inference-runtime` binaries verified at build time.

## Using a mirror on restricted networks (`HF_ENDPOINT`)

If your network has restricted access to `huggingface.co`, set the standard `HF_ENDPOINT` environment variable to a mirror such as `https://hf-mirror.com` before launching Knovum. Downloaded weights are still verified against pinned SHA-256 digests.

### macOS

Add the variable to `~/.zshrc` (or your active shell profile) and restart Knovum:

```bash
echo 'export HF_ENDPOINT="https://hf-mirror.com"' >> ~/.zshrc
source ~/.zshrc
```

### Windows

Set a persistent user environment variable in Command Prompt, then restart Knovum:

```bat
setx HF_ENDPOINT "https://hf-mirror.com"
```

You can also configure `HF_ENDPOINT` via **Win + R → `sysdm.cpl` → Advanced → Environment Variables**.
