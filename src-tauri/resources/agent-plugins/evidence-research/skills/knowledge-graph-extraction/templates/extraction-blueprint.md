# Knowledge Graph Extraction Summary

> Use this template to present a proposed graph blueprint before committing (when asked for a plan) or to summarize a completed atomic commit after verifying the `KnowledgeChangeReceipt`.

## 1. Extraction Scope & Graph Delta

- **Sources Analyzed**: [List of Space nodes inspected]
- **Commit Status**: `Proposed (Not Yet Committed)` | `Committed`
- **Objects**: [N created, M updated] — `Question`: [n] · `Evidence`: [n] · `Claim`: [n] · `Decision`: [n] · `Concept`: [n] · `Experiment`: [n]
- **Relations**: [K created, J updated] (`supports`: [n], `contradicts`: [n], `answers`: [n], `supersedes`: [n], other: [n])
- **Provenance Coverage**: [X / Y objects and relations anchored with verified `citeId`s]

## 2. Extracted Objects

| Type    | Title           | Status      | Core Statement / Observation | Grounding Source                   |
| ------- | --------------- | ----------- | ---------------------------- | ---------------------------------- |
| `Claim` | [Concise title] | `supported` | [Atomic statement]           | [Source title & section/timestamp] |

## 3. Typed Relations & Contested Links

| Source Object    | Relation Kind | Target Object | Confidence | Rationale                |
| ---------------- | ------------- | ------------- | ---------- | ------------------------ |
| [Evidence title] | `supports`    | [Claim title] | `0.90`     | [One-line justification] |

## 4. Deduplication & Open Gaps

- **Reused / Updated Existing Objects**: [Existing canvas objects updated or linked rather than duplicated]
- **Open Questions Added**: [Unresolved questions or contradictions surfaced for follow-up]
