# Cargo Development Profile & Target-Directory Hygiene

Load this reference when tuning Rust local compilation latency, disk usage, or link times.

## 1. Fast dev/test profile without sacrificing application backtraces

```toml
[profile.dev]
opt-level = 0
incremental = true
debug = "line-tables-only"

[profile.dev.package."*"]
debug = false

[profile.debugging]
inherits = "dev"
debug = true
```

Why this works:

- Application crates keep line tables so panic backtraces stay actionable.
- Third-party dependency crates drop debug info (`debug = false`), cutting link time and artifact disk footprint dramatically.
- Let Cargo keep each platform's native `split-debuginfo` default (`unpacked` on macOS avoids link-time `dsymutil`; `packed` `.pdb` on Windows MSVC).
- Switch to `--profile debugging` only when full local-variable inspection in a debugger is needed.

## 2. Target directory hygiene

- Use the checkout's normal `target/` directory with manifest default profiles.
- Serialize concurrent builds sharing a `target/` instead of cloning or copying target directories to bypass Cargo locks.
- Avoid ad-hoc `RUSTFLAGS`, `CARGO_INCREMENTAL`, or profile overrides that silently multiply cached artifact sets.
- Never run `cargo clean` while a dev server or background desktop build owns the target directory.
