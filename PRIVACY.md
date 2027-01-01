# Knovum Privacy Policy

**Effective date:** January 1, 2027  
**Applies to:** Knovum Desktop Application (Windows and macOS) and `https://knovum.app`  
**Publisher:** Zan (`madebyzan`)  
**Contact:** `support@knovum.app`

Knovum is a local-first desktop AI knowledge workspace. This policy explains what data Knovum stores on your device, when data leaves your device, how credentials and recordings are handled, and how you control or remove your data.

## 1. Local Persistence and Removal / Uninstall Behavior

By default, all workspace data is stored locally on your machine:

- Notes, Spaces, `.canvas` layouts, imported documents (PDF, Office, images, web captures), extracted text, full-text indexes (SQLite FTS5), semantic vector indexes (embedded LanceDB), and local backups remain on your disk.
- Application data is stored in Knovum's local data directory:
  - **Windows:** `%APPDATA%\com.zand.knovum`
  - **macOS:** `~/Library/Application Support/com.zand.knovum`
- Original imported documents are kept intact; highlights, annotations, and crops are stored in non-destructive sidecar files.

**Uninstall and data removal:** Uninstalling Knovum (for example via Windows Settings or `winget uninstall Zan.Knovum`) removes the application binaries while leaving your local data directory intact so your library is not deleted unintentionally. To permanently remove all local Spaces, indexes, recordings, backups, and stored credentials, delete the local data directory above along with any manually exported backup archives.

## 2. Microphone Access, Recordings, and Transcripts

- Knovum accesses your microphone only when you explicitly start audio recording or voice dictation, subject to your operating system's microphone permission prompt.
- Audio recordings and speech-to-text transcripts (powered by local `whisper.cpp` and `sherpa-onnx` runtimes) are processed and stored locally on your device. Knovum does not upload your recordings or transcripts to Knovum servers.
- You can delete any recording or transcript at any time inside Knovum, or revoke microphone access at any time in your operating system privacy settings.

## 3. AI Provider Credentials and Local Tokens

- API keys for third-party AI providers and local gateway tokens are stored locally on your device in dedicated host-managed databases (`secrets.db` and `local_gateway.db`) within the application data directory.
- Credential access is scoped to the main desktop application process and is never transmitted to Knovum servers.
- Both `secrets.db` and `local_gateway.db` are automatically excluded from workspace backups.
- You can view, edit, or delete stored credentials at any time in Knovum Settings, or revoke local client tokens immediately.

## 4. User-Chosen Cloud AI Providers and Provider-Side Retention

- Knovum works offline by default and does not require a cloud account.
- If you explicitly configure and invoke a cloud AI provider (BYOK) or external model endpoint, Knovum sends only the selected content, prompt, and task context needed to fulfill that request directly over HTTPS/TLS to the provider you chose.
- Knovum does not act as a relay for BYOK requests and does not log or retain your prompts or responses.
- Once transmitted to a third-party cloud AI provider that you selected, that provider is the recipient of the request; its data handling, logging, and retention are governed by that provider's own privacy policy and terms.

## 5. Optional Network Activity

- **Local model downloads:** Downloading local speech, OCR, or embedding models occurs only when you initiate the download. Model archives are verified against SHA-256 checksums.
- **Anonymous install counter:** Desktop builds may send a minimal daily anonymous ping containing a random hashed installation ID, app version, and OS platform to count active installs. No workspace content, file names, search queries, prompts, personal identifiers, or IP addresses are collected or stored.
- **Optional web portal:** Visit `https://knovum.app/privacy` for additional web-portal details if you choose to use optional web services.

## 6. Security

- All optional outbound network traffic (such as requests to user-chosen cloud AI providers, update checks, and model downloads) uses modern HTTPS/TLS encryption in transit.
- Local MCP and ACP agent integrations bind strictly to loopback (`127.0.0.1`), verify `Host` and `Origin` headers, and enforce OAuth 2.1 PKCE or scoped bearer tokens limited to the specific Spaces you approve.
- Local inference model weights are verified via SHA-256 checksums before use.

## 7. Consent and User Controls

Sensitive capabilities in Knovum are opt-in and under your direct control:

- **Microphone consent:** Granted and revocable through Windows or macOS system privacy settings.
- **Cloud AI consent:** No workspace data is sent to any cloud AI provider unless you configure a provider and explicitly invoke an AI action.
- **Local agent consent:** External MCP/ACP access is off by default, requires explicit per-Space approval, and can be revoked immediately in Settings.
- **Deletion & export:** You can export your data in open formats (`.canvas`, Markdown) and delete individual items, Spaces, recordings, transcripts, credentials, or the entire local data directory at any time.

## 8. Contact

For privacy questions or requests, contact `support@knovum.app` or open an issue at `https://github.com/madebyzan/knovum/issues`.
