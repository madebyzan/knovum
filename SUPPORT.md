# Support

Thanks for using Knovum. The best place to ask for help depends on what you need.

## Questions and usage help

Use [GitHub Discussions](https://github.com/madebyzan/knovum/discussions) for usage questions, configuration help, ideas, and conversations that are not confirmed bugs.

For local data locations, network boundaries, and uninstall steps, see [PRIVACY.md](PRIVACY.md).

## Bug reports

Use the [Bug Report issue form](https://github.com/madebyzan/knovum/issues/new?template=bug_report.yml) for reproducible problems. Include the Knovum version, operating system, steps to reproduce, and the expected and actual behavior.

Before posting logs or screenshots, remove API keys, access tokens, private file paths, personal information, and the contents of private documents.

## Feature requests

Use the [Feature Request issue form](https://github.com/madebyzan/knovum/issues/new?template=feature_request.yml). Describe the problem and the workflow you are trying to improve; implementation proposals are welcome but are not required.

## Security issues

Do not report suspected vulnerabilities in public Issues or Discussions. Follow the private disclosure instructions in [SECURITY.md](SECURITY.md).

## Common desktop issues

- **Bootstrap error from corrupted preferences:** Use the **Reset Settings** action to clear corrupted preferences and saved provider credentials as one recoverable step; your Spaces and databases remain intact.
- **Global shortcuts unavailable:** Another application may already own `Cmd/Ctrl+Shift+Space` (system-wide dictation) or `Cmd/Ctrl+Shift+K` (Quick Capture). Knovum continues running normally via the Dock, Taskbar, or Tray, and shortcuts can be adjusted in Settings.
- **Local model downloads time out:** On networks with restricted access to `huggingface.co`, set the `HF_ENDPOINT` environment variable to a mirror such as `https://hf-mirror.com` (`export HF_ENDPOINT="https://hf-mirror.com"` in `~/.zshrc` on macOS, or `setx HF_ENDPOINT "https://hf-mirror.com"` on Windows) and restart Knovum. Downloaded weights remain verified against pinned SHA-256 digests.

## Scope

Knovum is maintained as an open-source project. Community channels are the supported place for questions and reports; they are not a promise of private consulting or a response-time SLA.
