# Contributing to Knovum

Thank you for your interest in improving Knovum. Bug reports, focused feature proposals, code, translations, and documentation improvements are welcome.

For usage questions and support, see [SUPPORT.md](SUPPORT.md). For privacy disclosures, see [PRIVACY.md](PRIVACY.md). For security issues, follow [SECURITY.md](SECURITY.md); do not disclose vulnerabilities publicly.

## Before you start

- Search existing open and closed Issues and Discussions before opening a new topic.
- Use the Bug Report or Feature Request form for actionable product issues. Use [Discussions](https://github.com/madebyzan/knovum/discussions) for questions and exploratory ideas.
- For substantial product or architectural changes, open an Issue or Discussion first so the problem and intended scope can be discussed before implementation.
- Read [AGENTS.md](AGENTS.md) for the project contract, architectural boundaries, hard red lines, and verification commands.
- Read [docs/contributing/first-build.md](docs/contributing/first-build.md) for fast local setup (supported macOS and Windows targets automatically fetch precompiled `knovum-inference-runtime` archives).
- For UI translations, read [src/locales/README.md](src/locales/README.md) before editing locale files.

## Development and verification

Keep pull requests focused and small enough to review. Avoid unrelated refactors, formatting churn, lockfile changes, or new dependencies.

Run the narrowest relevant checks while iterating:

```bash
node scripts/checks/run.mjs fast --changed
```

When editing Markdown documentation or links, run:

```bash
pnpm check:docs
```

Before requesting review, run the full quality gate:

```bash
pnpm check
```

If your changes touch the Manifest V3 Chrome companion extension (`browser-extension/`), verify the extension build and tests as well. When a platform-specific check cannot be run locally, state that clearly in the PR and rely on the matching CI job. Do not describe an unrun check as passing.

All architectural layering, naming, generated contracts, Tauri capabilities, SQLite migration rules, docs integrity, and Python packaging invariants are enforced mechanically by the repository checks. In particular:

- Shipped SQLite migrations are append-only. Add a new numbered migration; never edit or remove one that has shipped.
- Generated wire contracts must be regenerated through the documented command (`pnpm contracts:generate`), not hand-edited.
- New third-party dependencies require a clear capability and maintenance rationale. See the dependency and custom-subsystem notes in the PR template.
- Security-sensitive changes must describe their trust boundary, permissions, data exposure, and verification.

## Pull request titles

PR titles are validated using the Conventional Commits format:

```text
<type>(<optional-scope>): <summary>
```

Allowed types are `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`, and `security`.

Examples:

- `feat(spaces): import JSON Canvas files`
- `fix(search): preserve filters after reload`
- `docs: clarify local model setup`
- `chore(deps): update Rust dependencies`
- `refactor(agent)!: replace the tool execution contract`

Use `!` before the colon to mark a breaking change. Dependabot PR titles already follow the accepted `chore(deps)` convention.

## Opening a pull request

- Explain the problem and the behavior or contract changed.
- Link related work with GitHub keywords such as `Fixes #123` when the PR resolves an Issue.
- Complete the repository PR template, including verification results and any relevant dependency or security analysis.
- Include screenshots or short recordings for meaningful UI changes where they help reviewers.
- Keep secrets, credentials, private user content, and local environment files out of commits, logs, and screenshots.
- Respond to review comments and resolve conversations when the change has been addressed.

Pull requests are admitted by the required CI checks, not by adding compatibility suppressions or ignoring failing checks. If a gate exposes a real issue, fix the root cause or explain the concrete limitation for review.
