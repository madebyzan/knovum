# Single-Source Cross-Language Contract Codegen Pattern

Load this reference when exporting Rust wire DTOs to TypeScript and/or Python without drift or dead types.

## 1. Single source of truth

- Rust owns IPC wire DTOs, error code enums, event names, and shared limits.
- Export TypeScript types with `ts-rs` into **one canonical generated root** (e.g. `src/shared/contracts/generated/<domain>/`), never scattered across multiple feature directories.
- Export JSON Schema (`schemars`) when generating Python Pydantic models (`datamodel-code-generator`) or validating JSON-RPC sidecar protocols.

## 2. Exclude codegen from production binaries

- Gate export helpers and `contract_codegen` modules behind a dedicated Cargo feature (e.g. `contract-codegen`, off in `default = []`).
- Host the generator CLI in a separate workspace tool crate (e.g. `src-tauri/tools/contract-exporter`) that enables the feature, so Cargo binary discovery never ships codegen executables inside desktop installers.

## 3. Drift-free CI verification (`check:contracts`)

- Regenerate into the working tree and verify both `git diff` and untracked files under the generator-owned output list are empty.
- Exclude generated files from authored-code lint/format rules, **but keep them enabled in dead-code detection (`knip`)** so unused wire DTOs fail CI immediately.
- Anchor frontend Zod runtime boundary schemas to generated types with `satisfies z.ZodType<GeneratedDto>`.
