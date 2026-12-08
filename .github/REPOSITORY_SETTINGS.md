# GitHub repository settings

This document records the repository-level controls that cannot be expressed by files in the Git tree. Review it when maintainership or the CI matrix changes.

Last audited: 2026-12-08.

## Current findings

- The repository is public and has Issues, Discussions, and GitHub Pages enabled.
- The repository has a classic protection configuration on `main`, but the last readable protection response reported status-check enforcement as off with no required contexts.
- No repository rulesets were returned by the GitHub API.
- Automatically deleting head branches after merge is disabled.
- Merge commits, rebase merges, and squash merges are all enabled.
- The squash-merge default is not configured to use the PR title.

The integration used for this audit could not read the detailed branch-protection endpoint (HTTP 403). Recheck the settings in the GitHub UI before changing them.

## Protect `main`

In **Settings → Rules → Rulesets** (or **Settings → Branches** for the existing classic rule), configure a rule targeting `main`:

- Require a pull request before merging; do not allow direct updates to `main`.
- Require these status checks:
  - `Conventional pull request title`
  - `Python quality`
  - `Web and source quality`
  - `Workflow definitions`
  - `Shipped migrations are immutable`
  - `Rust quality`
- Require conversation resolution before merging.
- Block force pushes and branch deletion.
- Apply the rule to administrators too; do not add a routine bypass.
- Keep the required approval count at zero while the project has one maintainer. A maintainer cannot approve their own PR; increasing this to one without adding another reviewer would create a deadlock. `CODEOWNERS` still requests the maintainer's review on contributor PRs.

Do not require the path-filtered `Static website checks` status globally: that workflow intentionally does not run for unrelated changes, so it can remain pending on PRs that do not touch the website.

The `Rust quality` job is the aggregate gate for both the platform-independent Rust static checks (dependency licenses, crate bans, formatting, and duplicate detection) and the three-platform Rust compile/test matrix. Requiring it avoids duplicating matrix checks in the branch rule.

## Merge behavior

In **Settings → General → Pull Requests**:

- Prefer squash merging as the only allowed merge method. It keeps the default branch history linear and makes one reviewed PR correspond to one main-branch commit.
- Set the default squash commit title to the pull request title. The PR-title workflow enforces Conventional Commit syntax, so the merged history remains readable and machine-friendly.
- Set the squash commit message to the PR description if a detailed commit body is desired.
- Enable automatic deletion of head branches after merge.

Keep auto-merge optional; it should not be used to bypass the required checks above.

## Actions permissions

In **Settings → Actions → General**:

- Set the default `GITHUB_TOKEN` permission to read repository contents.
- Do not allow GitHub Actions to create or approve pull requests unless a future, reviewed workflow specifically requires it.
- Keep write permissions job-scoped. Label workflows request only `issues: write`; release publishing requests `contents: write`, `id-token: write`, and `attestations: write` only on its final `publish` job; lock-refresh keeps its separate `contents: write` job scope.

## Security and analysis

In **Settings → Code security and analysis**:

- Enable Dependabot alerts and Dependabot security updates. The committed `.github/dependabot.yml` controls update schedules and grouping; it does not itself enable repository security alerts.
- Enable secret scanning and push protection.
- Enable private vulnerability reporting. The repository includes `.github/VULNERABILITY_REPORT.yml` and [SECURITY.md](../SECURITY.md) for that flow.
- Enable CodeQL code scanning for JavaScript/TypeScript, Python, Rust, and GitHub Actions where supported by the selected setup. Review the initial findings before making code-scanning results a required merge check.

## Review when the project grows

- Add subsystem teams or maintainers to `CODEOWNERS` when ownership is delegated.
- Require at least one independent approval after there is another active maintainer.
- Consider a merge queue if concurrent contributions make required checks frequently stale.
- Add status checks to the branch rule only after they have run successfully on a PR and their names have been confirmed in the Checks UI.
