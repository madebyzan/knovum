---
name: docs-integrity-guard
description: Audit Markdown documentation for broken relative links, stale backtick code-path references, and retired terminology regressions. Use after refactoring directories or modules, before merging documentation updates, or when building a single-source documentation map and canonical glossary. Do not use for API reference generation (TypeDoc/rustdoc) or marketing copywriting.
---

# Documentation Integrity Guard

Keep documentation synchronized with the real codebase by checking links, code-path references, and retired aliases deterministically before merge.

## When to use

- After moving, renaming, or deleting source directories, scripts, or Markdown docs.
- After renaming domain concepts or retiring legacy identifiers across languages/layers.
- When establishing a single-authoritative-document map (`docs/README.md`) and a canonical glossary.

## When NOT to use

- Generating API reference docs from code comments.
- Polishing prose style, translation quality, or marketing copy.

## Workflow

1. **Run the deterministic audit** (read-only):

   ```bash
   node .agents/skills/docs-integrity-guard/scripts/check-docs-integrity.mjs --root . --format json
   ```

   Pass `--config <path>` when the repository defines custom doc roots, path prefixes, ignore prefixes, or retired terms (see `assets/docs-guard.example.json`).

2. **Triage reported findings**:
   - `broken-link`: Update the Markdown target or remove the dead reference.
   - `missing-path`: Verify whether the referenced source file moved or was deleted; update backtick paths to the current owner.
   - `retired-term`: Replace legacy aliases with the canonical identifier. Keep the glossary file itself in `allowBannedInFiles` only if it explicitly lists retired aliases in a deprecation table.

3. **Keep one authoritative owner per concern**:
   - When fixing drift, avoid duplicating the same specification in multiple docs; link to the single owning document instead.

4. **Re-run the script** until exit code is `0`.

## Script CLI reference

- `--root <dir>`: Repository root directory (default: `.`).
- `--config <file>`: JSON config file (relative to `--root` or absolute).
- `--docs <csv>`: Comma-separated Markdown files or directories to scan.
- `--path-roots <csv>`: Top-level path roots matched inside backticks (default: `src,docs,scripts,packages,apps,crates,python,tests`).
- `--banned <csv>`: Additional retired terms to reject.
- `--format <text|json>`: Output format (default: `text`).

Exit codes: `0` passed, `1` violations found, `2` invalid arguments or config.

## Collaboration with other skills

- Pair with `architecture-guardrails` after structural refactors to sync docs with new module paths.
- Wire the script into the fast static phase of `ci-quality-pipeline`.

## On-demand resources

- Read `references/doc-architecture-pattern.md` when designing a single-source documentation index or canonical cross-language glossary.
- Copy `assets/docs-guard.example.json` to bootstrap repository-specific configuration.
