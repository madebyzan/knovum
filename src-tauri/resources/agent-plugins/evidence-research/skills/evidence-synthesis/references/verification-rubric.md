# Evidence Verification & Confidence Rubric

Load this reference when grading source authority, testing source independence, resolving cross-source conflicts, or calibrating confidence before delivering a brief.

## 1. Four-tier source reliability hierarchy

| Tier       | Classification               | Examples in a Knovum Space                                                                                                                                                          | How to use                                                                                       |
| ---------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **Tier A** | Primary / Direct             | Signed contracts, official specs, raw benchmark/CSV tables, verbatim audio/video transcripts with timestamps, direct visual inspection of charts/slides, executed decision records. | Can anchor headline claims directly.                                                             |
| **Tier B** | Corroborated Secondary       | Structured synthesis notes, third-party analyst reports, or meeting recaps that explicitly cite verifiable Tier A artifacts and align with at least one independent source.         | Acceptable for supporting context; verify exact numbers against Tier A when available.           |
| **Tier C** | Single-Source Secondary      | One internal memo, single interview note, or web clip without an inspectable primary source in the Space.                                                                           | Present with explicit attribution ("According to X..."); never elevate to established consensus. |
| **Tier D** | Unverified / Stale Assertion | Undated scratch notes, brainstorm sticky notes, unattributed paraphrases, or drafts superseded by later revisions.                                                                  | Flag explicitly as unverified or superseded; never treat as proof.                               |

## 2. Source-independence test (preventing echo inflation)

Before claiming "multiple sources agree":

1. Trace each citing note back to its upstream origin (author, URL, meeting date, or referenced report).
2. Collapse derivative chains into **one** independent source (`N=1`) if Note B and Note C merely summarize Article A or quote the same speaker.
3. True corroboration requires distinct data collection, independent observation, or separate primary artifacts.

## 3. Contradiction triage order

When two Space sources disagree, evaluate in strict order before declaring an unresolved conflict:

1. **Recency & supersession** — Check timestamps, document version headers, and Space history (`list-knowledge-events`, `supersedes` relations). A newer approved decision supersedes an earlier draft.
2. **Scope & population** — Check whether the two sources measure different cohorts, geographies, product tiers, or time windows.
3. **Metric & definition** — Check whether identical labels hide different formulas (e.g., gross vs. net, p50 vs. p95, list price vs. realized price).
4. **Primary vs. derivative** — Prefer the primary artifact (table, transcript, spec) over a secondhand paraphrase.
5. **Genuine conflict** — If all four checks leave an irreconcilable disagreement, present both positions side by side with their respective tiers and record an explicit open question.

## 4. Confidence calibration

- **High**: Anchored by at least one Tier A source (or two independent Tier B sources), key disconfirming angles checked, and no unresolved material contradictions.
- **Medium**: Supported by credible evidence, but depends on a single independent source, partial scope coverage, or explicitly stated working assumptions.
- **Low**: Preliminary, materially conflicting, or dominated by Tier C/D evidence; critical primary data is absent.
- **Insufficient**: The Space lacks the primary evidence required to recommend a direction. Decline to guess and specify the exact missing artifacts.

## 5. Pre-delivery quality gate

- Every headline claim maps to an inspected passage or asset (not just a title or search snippet).
- Echo chains are collapsed so independent source counts are honest.
- Verified Space facts, analytical inferences, and missing evidence are visually distinct.
- Citation format matches the output surface (`[C1]` silent trailing badges in chat & Knovum Markdown; natural prose references only in rendered `.pdf`/`.docx`/`.pptx`/`.html`).
- Every reported canvas write or export corresponds to a completed Action receipt.
