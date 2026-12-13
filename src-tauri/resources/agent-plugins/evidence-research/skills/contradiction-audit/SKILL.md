---
name: contradiction-audit
description: Audit a draft document, thesis, or set of Knovum Space sources for factual inconsistencies, silent contradictions, version drift, unsupported leaps, and outdated claims. Use for fact-checking, red-teaming proposals, checking consistency across meeting notes or specs, and verifying drafts before publication.
---

# Cross-Source Contradiction & Fact-Check Audit

Use this workflow when the user wants to verify whether a draft, claim set, or collection of Space notes holds up against primary sources, or wants to uncover hidden contradictions and stale assumptions across a Space. Respond in the user's language.

## 1. Lock the audit target and baseline

- Identify the exact target being audited: a specific canvas node/draft, a user-supplied thesis, or the consistency across a set of Space nodes.
- Read the target node in full (`read_node` + `read_node_chunks`) before auditing—never audit from a summary or partial snippet.
- Extract a numbered list of **atomic, checkable claims** from the target, prioritizing:
  1. Quantitative figures, dates, timelines, and pricing/metrics.
  2. Attributions ("Team X decided...", "Report Y showed...").
  3. Causal or comparative assertions ("A outperforms B because...").
  4. Scope boundaries and hard commitments ("all", "never", "required by Q3").

## 2. Run disconfirmation-first verification

- For each atomic claim, search the rest of the Space (`search_nodes` with `|` OR aliases and `mode="nodes"`) specifically for **counter-evidence, newer revisions, and original primary sources**, not just confirming snippets.
- Inspect existing Space graph state when relevant: load `category="knowledge"` schemas via `list_actions` and query `list-relations` (checking existing `contradicts` and `supersedes` links), `list-knowledge-health`, and `list-knowledge-events` (checking recent updates or status changes).
- Read exact surrounding context via `read_node_chunks` (`aroundChunkId` + `contextChunks`) so caveats, negations, or footnotes are never clipped out.
- Inspect visual assets (charts, slides, tables in images) directly whenever a claim cites numerical or visual data that may not be fully indexed.

## 3. Classify every discrepancy rigorously

Load `references/conflict-taxonomy.md` to assign an exact **verdict code** and **conflict class** to each audited claim.

- Assign one verdict per claim: `Verified`, `Qualified`, `Contradicted`, `Superseded`, or `Unsupported`.
- Separate **real contradictions** (two authoritative sources make mutually incompatible claims on the same scope) from **version drift** (a newer decision superseded an older note) and **scope/metric mismatches** (two sources appear to conflict only because definitions or populations differ).
- Never smooth over a conflict by averaging two conflicting numbers or silently picking whichever source sounds more polished.

## 4. Deliver an actionable audit report (and surgical edits only when asked)

Load `templates/audit-report.md` to structure the audit ledger clearly.

- **Lead with severity**: summarize total claims audited, blocking contradictions/superseded facts first, then qualifications and unsupported statements, and verified claims last (or condensed).
- **Show side-by-side proof**: for every non-verified claim, quote or cite the target statement alongside the exact conflicting Space evidence (using `[C1]` silent trailing footnote markers in chat and Knovum Markdown, and natural prose citations in rendered non-Markdown exports).
- **Surgical revision boundary**: do _not_ mutate canvas nodes during a read-only audit. Only when the user explicitly asks to fix the draft, apply targeted replacements via `run_action` with `update-node` (passing the exact `expectedKnowledgeRevision` from `read_node` and minimal `edits`), or record `contradicts`/`supersedes` links via `commit-knowledge-changes` when asked to persist findings to the knowledge graph.

## On-demand resources

- `references/conflict-taxonomy.md` — 5 verdict codes, 6 conflict classes, and severity triage rules.
- `templates/audit-report.md` — Claim-by-claim audit ledger with side-by-side discrepancies and redline proposals.
