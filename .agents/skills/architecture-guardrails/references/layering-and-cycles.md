# Layering, Cycle Breaking, and Registry Extension Patterns

Load this reference when designing module boundaries, untangling circular dependencies, or eliminating cross-layer `switch`/`v-if` hubs.

## 1. Frontend macro layering & feature isolation

```text
app/          Router, app-wide policy, bootstrap orchestration, cross-feature wiring
  |
shell/        Workbench chrome, layout, command palette, global error boundaries
  |
features/     Vertical business capabilities; features NEVER import sibling features, app/, or shell/
  |
foundation/   Cross-cutting runtime infrastructure (2+ consumers or sole OS/IPC/auth boundary)
  |
shared/       Pure neutral contracts (shared/contracts/) and durable UI primitives (shared/ui/)
```

Key anti-drift rules:

- `app/` may import only top-level public feature entrypoints (no deep penetration into feature internals).
- `presentation/` modules and UI components consume state/query contracts, never raw IPC clients, persistence adapters, or OS SDKs directly.
- Avoid source path aliases (`@/...`) when enforcing ownership visibility—relative imports make upward or cross-feature leaks immediately visible in code review.
- Keep headless kernels (`core/`) strictly framework-free (zero Vue/React/Pinia/DOM/canvas-SDK imports).

## 2. Backend L0–L5 acyclic DAG (Rust / Go / Python)

```text
L5  app/            Composition root, plugin registration, cross-capability hooks, shutdown
     |
L4  shell/, backup/ OS lifecycle, whole-app maintenance/backup orchestration
     |
L3  capabilities/   Product capabilities (strictly unidirectional if any cross-capability edge exists)
     |
L2  engines/        Reusable domain/compute engines (never import L3–L5)
     |
L1  storage/        Concrete persistence, secrets, preferences, transport adapters
     |
L0  foundation/     Strict leaf: ZERO imports to any peer module
```

Enforce acyclicity mechanically with Tarjan Strongly Connected Components (`max SCC size == 1`) in a repository architecture test.

## 3. Cycle-breaking playbook

Never resolve a dependency cycle by adding an upward import or a compatibility shim:

1. **Extract an L0 readiness/transport primitive**: if `storage` (L1) needs to await `backup` (L4) startup maintenance, place a `maintenance_gate` barrier in `L0 foundation/`; L1 awaits the barrier while L4 fulfills it at startup.
2. **Invert control via startup hooks**: if a generic scheduler needs capability-specific step execution or recovery, persist a policy column (`recovery_policy`) and pass typed `SchedulerHooks` from L5 composition root rather than hardcoding capability workflow IDs inside the scheduler.
3. **Import shared wire contracts directly**: let engines and capabilities import the neutral contracts crate/package directly instead of re-exporting through a peer engine.

## 4. Declarative registries over cross-layer branching

When adding a new provider, model, content kind, or renderer forces edits across multiple `switch`, `match`, or `v-if` chains:

- Define a typed descriptor or registry (`ProviderDescriptor`, `ContentKindRegistry`, `RendererRegistry`).
- Register capability contributions once at feature/app composition time.
- Keep core dispatch loops data-driven over the registry.
