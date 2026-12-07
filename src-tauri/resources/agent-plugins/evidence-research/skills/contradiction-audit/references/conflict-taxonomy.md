# Conflict Taxonomy & Audit Verdict Codes

Load this reference when classifying audited claims, diagnosing why two Space sources disagree, or prioritizing findings by severity.

## 1. Claim verdict codes

| Verdict          | Meaning                                                                                                                      | Required Action                                                         |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **Verified**     | Directly confirmed by an inspected primary or corroborated Space source matching scope, metric, and timeframe.               | Keep as written.                                                        |
| **Qualified**    | Directionally supported, but omits a critical scope limit, date window, sample boundary, or condition present in the source. | Add the missing qualifier or caveat.                                    |
| **Contradicted** | Directly refuted by higher-tier or equal-tier Space evidence covering the same scope.                                        | Correct immediately or surface both positions explicitly if unresolved. |
| **Superseded**   | Matched an older Space artifact, but a newer approved decision, revision, or release record overrides it.                    | Update to the current revision and note the superseding source.         |
| **Unsupported**  | No inspected Space source backs the claim (including silent extrapolations from general knowledge).                          | Delete, downgrade to explicit assumption, or locate primary proof.      |

## 2. Six root-cause conflict classes

1. **Version Supersession (`STALE`)**: Draft quotes v1 spec or an earlier meeting note after a later meeting/spec changed the decision.
2. **Scope Divergence (`SCOPE`)**: Claim generalizes a narrow finding (e.g., one region, beta cohort, or single customer) into a universal statement.
3. **Metric / Definition Mismatch (`METRIC`)**: Two numbers disagree because they use different units, baselines, denominators, or percentiles (e.g., monthly vs. annual, p50 vs. p99).
4. **Primary-vs-Summary Distortion (`TELEPHONE`)**: A secondhand summary simplified or reversed a nuance present in the original transcript, chart, or contract.
5. **Silent Extrapolation (`LEAP`)**: Draft states an inference, forecast, or external assumption as if it were an observed Space fact.
6. **Unresolved Factual Conflict (`CONFLICT`)**: Two authoritative primary sources genuinely disagree on the same scope and timeframe.

## 3. Severity triage

- **Blocker (Fix before publishing)**: `Contradicted` or `Superseded` claims affecting numbers, commitments, legal/technical specs, or the headline verdict.
- **Warning (Clarify before publishing)**: `Qualified` claims with misleading omissions, `Unsupported` assertions presented as facts, or `CONFLICT` items hidden from the reader.
- **Note (Optional polish)**: Minor wording precision or attribution improvements where the underlying fact is sound.
