---
name: ci-quality-pipeline
description: Design fast, deterministic, cost-controlled local check runners and GitHub Actions workflows across TypeScript, Rust, and Python repositories. Use when speeding up slow local/CI checks, fixing cross-platform command runners (Windows/macOS/Linux), separating deterministic PR gates from scheduled security audits, or optimizing Rust Cargo dev/CI caching. Do not use for Kubernetes deployment pipelines or application-level E2E test authoring.
---

# CI & Quality Pipeline Governance

Make quality gates answer in minutes, depend strictly on the change under review, and run reliably on macOS, Linux, and Windows.

## When to use

- Replacing serial shell `&&` scripts with phased fail-fast parallel check orchestration.
- Auditing GitHub Actions workflows for missing token permissions, floating action refs, or PR gates blocked by unrelated external CVE disclosures.
- Optimizing slow Rust/C++ CI matrices and Cargo development build profiles.

## When NOT to use

- Cloud infrastructure provisioning, container orchestration, or release marketing automation.
- Dependency selection and license/advisory triage (use `dependency-supply-chain`).

## Deterministic tools

1. **Cross-platform phased fail-fast check runner**:

   ```bash
   node .agents/skills/ci-quality-pipeline/scripts/run-phased-checks.mjs --config check-phases.json --target web --dry-run
   node .agents/skills/ci-quality-pipeline/scripts/run-phased-checks.mjs --config check-phases.json --target web
   ```

   Executes fast static checks in Phase 1 (lint, format, doc links, structure), medium type/graph checks in Phase 2 (typecheck, dependency graph, dead code), and CPU-sensitive tests in Phase 3. Automatically handles Windows `ComSpec /d /c *.cmd` shims and `process.execPath`.

2. **GitHub Actions workflow static audit** (read-only):

   ```bash
   node .agents/skills/ci-quality-pipeline/scripts/audit-github-workflows.mjs --root . --format json
   ```

   Flags missing top-level `permissions`, floating `@main`/`@master` action refs, and non-deterministic advisory audits embedded inside `pull_request` workflows.

## Core pipeline design rules

1. **PR gates must be deterministic**: run lint, format, typecheck, tests, architecture checks, and dependency *licenses* on every PR. Move external *advisory* audits (`npm audit`, `cargo deny check advisories`, `uv audit`) to a weekly `security.yml` and a blocking pre-release check.
2. **Single composite build environment**: declare heavy native toolchains (Rust/C++/Protobuf/libclang) in one `.github/actions/setup-*-build` composite action so every job shares identical versions and cache logic.
3. **Trunk-published, failure-preserving cache**: publish one Cargo/native cache per OS/arch from `main` (`save-if`), enable `cache-on-failure: true` so retries after platform failures stay warm, and provide a manual `workflow_dispatch` single-platform check to avoid burning full matrices while debugging.
4. **Lint workflows as code**: run `actionlint` in PR checks so YAML/expression errors fail in seconds instead of wasting desktop runners.

## On-demand resources

- Read `references/ci-cost-and-caching.md` for workflow topology templates (`quality.yml`, `security.yml`, `platform-check.yml`, `release-candidate.yml`).
- Read `references/cargo-dev-profile-tuning.md` for Cargo dev/test debuginfo and target-directory hygiene.
- Copy `assets/check-phases.example.json` to configure `run-phased-checks.mjs` for your repository.
