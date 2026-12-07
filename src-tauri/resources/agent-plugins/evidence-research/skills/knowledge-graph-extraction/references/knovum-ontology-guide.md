# Knovum Knowledge Graph Ontology & Commit Guide

Load this reference before constructing a `commit-knowledge-changes` payload so every object type, property, relation direction, provenance link, and canvas position conforms to Knovum's schema.

## 1. System object types & required properties

Always verify against `list-object-types` (a Space may also define custom object types). Knovum's six built-in system types are:

| `objectTypeId`      | Role                                                              | Required / Standard `properties`             | Typical `status`                                   |
| ------------------- | ----------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------- |
| `system:question`   | Open or resolved research question                                | `question` (required)                        | `open` / `resolved` / `draft`                      |
| `system:evidence`   | Source-grounded observation, quote, or measurement                | `observation` (required)                     | `verified` / `draft` / `contested`                 |
| `system:claim`      | Atomic assertion that can be supported, challenged, or superseded | `statement` (required)                       | `supported` / `contested` / `draft` / `superseded` |
| `system:decision`   | Concrete choice with rationale and context                        | `decision` (required), `owner` (optional)    | `proposed` / `accepted` / `superseded`             |
| `system:concept`    | Reusable domain entity, term, or mechanism                        | `definition` (optional)                      | `active` / `draft`                                 |
| `system:experiment` | Hypothesis, method, and observed outcome                          | `hypothesis` (optional), `result` (optional) | `planned` / `running` / `completed`                |

## 2. Directed relation vocabulary (`RelationKind`)

Use exact kebab-case relation kinds and keep directionality consistent (`sourceId -> targetId`):

| `kind`         | Canonical direction (`source -> target`)                     | When to use                                                                                                            |
| -------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `supports`     | `Evidence` / `Experiment` / `Claim` → `Claim` / `Decision`   | Primary or corroborated proof backing an assertion or choice                                                           |
| `contradicts`  | `Evidence` / `Claim` → `Claim` / `Decision`                  | Disconfirming proof or incompatible assertion (also mark `status: "contested"` via `update-relation` when appropriate) |
| `answers`      | `Claim` / `Decision` / `Evidence` → `Question`               | Resolves or partially addresses an open research question                                                              |
| `supersedes`   | Newer `Decision` / `Claim` → Older `Decision` / `Claim`      | Explicitly replaces a stale or revoked conclusion                                                                      |
| `depends-on`   | `Decision` / `Claim` → `Claim` / `Concept` / `Question`      | Validity of source hinges on target holding true                                                                       |
| `derives-from` | Derived `Claim` / `Decision` → Upstream source or `Evidence` | Synthesized directly from upstream material                                                                            |
| `caused-by`    | Effect `Claim` / `Evidence` → Cause `Claim` / `Concept`      | Explicit causal mechanism grounded in source evidence                                                                  |
| `uses`         | `Decision` / `Experiment` → `Concept` / `Evidence`           | Operationalizes a concept or dataset                                                                                   |
| `reference`    | Any object → Source / `Concept`                              | Non-evaluative citation or background link                                                                             |
| `related`      | Any object → Any object                                      | Fallback only when none of the 9 typed relations fit                                                                   |

## 3. Provenance rules (`add-cited-provenance`)

- Always prefer `op: "add-cited-provenance"` with `targetKind` (`"object"` or `"relation"`), `targetId` (either a `tempId` created earlier in the same commit or an existing ID), and `citeId` (exact ID returned by `search_knowledge`, `read_node`, or `read_node_chunks` in this run).
- Attach provenance to **every** newly created `Evidence` object and to every `supports` / `contradicts` relation backed by an inspected passage.
- Never fabricate a `citeId` or guess a `sourceRevision`.

## 4. Spatial layout heuristics (`position: { x, y }`)

To keep the Knovum canvas readable without overlapping cards:

1. Check existing node bounds from Space metadata or place the new cluster in open canvas space to the right of or below existing content.
2. Arrange extracted objects in clear left-to-right reasoning columns (~`380px` horizontal spacing, ~`220px` vertical spacing):
   - Column 1 (`x = baseX`): `Question` / `Concept`
   - Column 2 (`x = baseX + 380`): `Evidence` / `Experiment`
   - Column 3 (`x = baseX + 760`): `Claim`
   - Column 4 (`x = baseX + 1140`): `Decision`
3. Keep closely related `Evidence` cards vertically aligned near the `Claim` they support so relation arrows stay short and uncrossed.
