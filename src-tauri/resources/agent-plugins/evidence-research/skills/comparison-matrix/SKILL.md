---
name: comparison-matrix
description: Build a structured, evidence-grounded comparison matrix across multiple entities, papers, vendors, tools, architectures, or proposals in a Knovum Space. Use for literature review tables, vendor or tool evaluations, competitive analysis, architecture trade-off comparisons, and side-by-side option matrices.
---

# Structured Multi-Entity Comparison Matrix

Use this workflow when comparing 2 or more entities (vendors, research papers, technical designs, products, candidates, or policy options) across sources stored in a Knovum Space. Respond in the user's language.

## 1. Lock the comparison entities and evaluation schema first

Before diving deep into individual documents, establish a strict schema so every entity is judged on identical criteria:

1. **Confirm the entity list** from the user's prompt and Space inventory (`list_space_resources`, `search_knowledge` with `mode="nodes"`).
2. **Define 4–8 comparable dimensions** split clearly into:
   - **Hard constraints / deal-breakers** (pass/fail criteria that can disqualify an option).
   - **Core evaluation dimensions** (quantitative metrics, architectural capabilities, methodology, cost, risk, or timeline).
3. Load `references/matrix-methodology.md` when normalizing heterogeneous units/timeframes, designing scoring criteria, or handling incomplete source coverage.

## 2. Extract cell values systematically per entity

- For each entity, read primary passages (`read_node` → `read_node_chunks`, plus visual inspection for benchmark charts/slides/tables) rather than relying on titles or summaries.
- When comparing 4+ entities across large documents, delegate bounded per-entity extraction passes to the `research` subagent using the exact same dimension list so every entity gets identical coverage.
- **Enforce strict cell honesty** across every cell in the matrix:
  - **Reported value**: exact figure, specification, or quote with normalized units/timeframe.
  - **`Confirmed absent`**: source explicitly states the feature/result is unsupported or absent.
  - **`Not reported in Space`**: Space sources do not cover this dimension for this entity—never silently fill blank cells from general training knowledge!
  - **`Conflicting`**: two Space sources report incompatible values; display both with their tiers/dates.

## 3. Synthesize trade-offs and scenario fit

- Do not stop at a raw table. Highlight:
  1. **Dominant differences**: the 2–3 dimensions that actually separate the options (filtering out dimensions where all entities are identical).
  2. **Trade-off frontier**: what you gain and what you sacrifice with each leading option.
  3. **Scenario fit**: which option wins under different priority profiles (e.g., lowest latency vs. lowest cost vs. strictest compliance), rather than forcing a fake universal score when weights are unstated.

## 4. Publish cleanly for the target surface

Load `templates/comparison-matrix.md` to format the deliverable.

- **Conversation & Knovum Markdown canvas nodes** (`create_node` / `update-node`): attach `[C1]` markers strictly as silent trailing footnotes after supported claims or cell notes so Knovum renders interactive source badges and strips them cleanly on export. Never add a `Sources` / `引用速查` table.
- **Rendered external documents** (`render-document` to `.pdf`, `.docx`, `.pptx`, `.html`): zero `C`-number markers; cite sources naturally by document title, table/slide number, date, or author.
- Only claim a canvas node or rendered file was created after receiving a completed Action receipt.

## On-demand resources

- `references/matrix-methodology.md` — Dimension design, unit/timeframe normalization, cell-state discipline, and avoiding false precision.
- `templates/comparison-matrix.md` — Complete evaluation matrix template with criteria definitions, side-by-side table, trade-off analysis, and scenario recommendations.
