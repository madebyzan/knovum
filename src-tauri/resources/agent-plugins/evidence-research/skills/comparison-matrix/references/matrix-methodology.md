# Comparison Matrix Methodology & Normalization Rules

Load this reference when designing evaluation criteria, normalizing metrics across disparate Space documents, or deciding how to score options without false precision.

## 1. Designing high-signal dimensions

- **Anchor dimensions to the decision**: include only criteria that could plausibly change which option is chosen.
- **Separate hard constraints from weighted trade-offs**: mark non-negotiable requirements (e.g., local-first support, budget cap, license compatibility, minimum sample size) explicitly as `Pass / Fail / Unknown`.
- **Keep cell values comparable**: every column/row for a given dimension should use the same unit, denominator, and measurement basis.

## 2. Four explicit cell states (never conflate them)

| Cell State                | Meaning                                                            | Formatting Rule                                                              |
| ------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| **Verified Value**        | Explicitly stated in an inspected Space source                     | Quote exact metric + unit + scope/date (e.g., `120 ms p95 (v2.1 benchmark)`) |
| **Confirmed Absent**      | Source explicitly states feature is unsupported or result was null | Write `No (confirmed)` with locator                                          |
| **Not Reported in Space** | No inspected Space source covers this dimension for this entity    | Write `Not reported` — never backfill from unverified general knowledge      |
| **Conflicting Sources**   | Two Space sources give incompatible values on the same scope       | Write `Conflict: X vs. Y` and explain in the Discrepancies section           |

## 3. Normalizing heterogeneous sources

When documents report metrics differently:

1. **State both raw and normalized values** (e.g., `$1,200/yr ($100/mo)`), so readers can audit the conversion.
2. **Preserve baseline and cohort**: never compare a p50 latency from Source A directly against a p99 latency from Source B without flagging the mismatch.
3. **Avoid false-precision point scores**: do not invent arbitrary `1–10` ratings or weighted percentages unless the user explicitly supplied the weights and rubric. Prefer observable tiers (`Meets`, `Partial`, `Fails`) plus scenario-based recommendations.

## 4. Coverage asymmetry warning

If Entity A has 5 primary Space documents and Entity B only has 1 brief marketing page, explicitly call out **evidence asymmetry** before ranking them—an entity with more detailed documentation often reveals more known limitations than an undocumented competitor.
