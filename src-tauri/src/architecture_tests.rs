//! Repository-wide Rust architectural invariant tests.
//!
//! Enforces:
//! 1. Acyclic top-level module graph (Tarjan SCC max size == 1).
//! 2. Strict L0–L5 layering boundaries (no upward engine edges, no `spaces -> voices`).
//! 3. Zero hardcoded feature workflow/step literals in `spaces/runs/scheduler/`.
//! 4. Every `#[tauri::command]` entrypoint stays thin (<= 40 lines).
//! 5. Zero inline SQL in `spaces/agent_mcp_server/extensions/proxy.rs`.
//! 6. Non-test Rust nesting depth <= 5 and non-test Rust file size <= 350 non-blank lines.
//! 7. Every registered Tauri command is granted by a capability in `src-tauri/capabilities/`.
//! 8. No sibling `foo.rs` + `foo/` pairs, no single-file `mod.rs` leaf directories, and no non-test `#[path]` indirection.

use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    path::{Path, PathBuf},
};

fn src_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("src")
}

fn collect_rs_files(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_rs_files(&path, out);
        } else if path.extension().and_then(|e| e.to_str()) == Some("rs") {
            out.push(path);
        }
    }
}

fn top_level_modules(root: &Path) -> BTreeSet<String> {
    let mut mods = BTreeSet::new();
    for entry in fs::read_dir(root).expect("read src root").flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let stem = name.strip_suffix(".rs").unwrap_or(&name);
        if !matches!(
            stem,
            "lib" | "main" | "contract_codegen" | "architecture_tests"
        ) && !stem.starts_with('.')
        {
            mods.insert(stem.to_owned());
        }
    }
    mods
}

fn strip_comments_and_strings(src: &str) -> String {
    let bytes = src.as_bytes();
    let mut out = String::with_capacity(src.len());
    let mut i = 0;
    while i < bytes.len() {
        if i + 1 < bytes.len() && bytes[i] == b'/' && bytes[i + 1] == b'/' {
            while i < bytes.len() && bytes[i] != b'\n' {
                i += 1;
            }
            continue;
        }
        if i + 1 < bytes.len() && bytes[i] == b'/' && bytes[i + 1] == b'*' {
            i += 2;
            let mut depth = 1usize;
            while i + 1 < bytes.len() && depth > 0 {
                if bytes[i] == b'/' && bytes[i + 1] == b'*' {
                    depth += 1;
                    i += 2;
                } else if bytes[i] == b'*' && bytes[i + 1] == b'/' {
                    depth -= 1;
                    i += 2;
                } else {
                    i += 1;
                }
            }
            continue;
        }
        if bytes[i] == b'"' {
            out.push(' ');
            i += 1;
            while i < bytes.len() {
                if bytes[i] == b'\\' {
                    i += 2;
                } else if bytes[i] == b'"' {
                    i += 1;
                    break;
                } else {
                    i += 1;
                }
            }
            continue;
        }
        out.push(bytes[i] as char);
        i += 1;
    }
    out
}

fn extract_crate_deps(src: &str, top_mods: &BTreeSet<String>, owner: &str) -> BTreeSet<String> {
    let cleaned = strip_comments_and_strings(src);
    let mut deps = BTreeSet::new();
    let bytes = cleaned.as_bytes();
    let needle = b"crate::";
    let mut i = 0;
    while i + needle.len() < bytes.len() {
        if &bytes[i..i + needle.len()] == needle
            && (i == 0 || !(bytes[i - 1].is_ascii_alphanumeric() || bytes[i - 1] == b'_'))
        {
            let mut j = i + needle.len();
            if j < bytes.len() && bytes[j] == b'{' {
                let start = j + 1;
                let mut depth = 1usize;
                j += 1;
                while j < bytes.len() && depth > 0 {
                    match bytes[j] {
                        b'{' => depth += 1,
                        b'}' => depth -= 1,
                        _ => {}
                    }
                    j += 1;
                }
                let inner = &cleaned[start..j.saturating_sub(1)];
                // Collect top-level items inside `{ a::b, c::{d, e} }` at brace depth 0.
                let mut cur = String::new();
                let mut sub_depth = 0usize;
                for ch in inner.chars() {
                    match ch {
                        '{' => sub_depth += 1,
                        '}' => sub_depth = sub_depth.saturating_sub(1),
                        ',' if sub_depth == 0 => {
                            let tok = cur.trim().split("::").next().unwrap_or("").trim();
                            if top_mods.contains(tok) && tok != owner {
                                deps.insert(tok.to_owned());
                            }
                            cur.clear();
                        }
                        _ if sub_depth == 0 => cur.push(ch),
                        _ => {}
                    }
                }
                let tok = cur.trim().split("::").next().unwrap_or("").trim();
                if top_mods.contains(tok) && tok != owner {
                    deps.insert(tok.to_owned());
                }
            } else {
                let start = j;
                while j < bytes.len() && (bytes[j].is_ascii_alphanumeric() || bytes[j] == b'_') {
                    j += 1;
                }
                let tok = &cleaned[start..j];
                if top_mods.contains(tok) && tok != owner {
                    deps.insert(tok.to_owned());
                }
            }
            i = j;
        } else {
            i += 1;
        }
    }
    deps
}

fn build_top_level_graph() -> (BTreeSet<String>, BTreeMap<String, BTreeSet<String>>) {
    let root = src_root();
    let mods = top_level_modules(&root);
    let mut graph: BTreeMap<String, BTreeSet<String>> =
        mods.iter().map(|m| (m.clone(), BTreeSet::new())).collect();
    let mut files = Vec::new();
    collect_rs_files(&root, &mut files);
    for file in files {
        let rel = file.strip_prefix(&root).expect("relative to src");
        let first = rel
            .components()
            .next()
            .expect("component")
            .as_os_str()
            .to_string_lossy();
        let owner = first.strip_suffix(".rs").unwrap_or(&first);
        if !mods.contains(owner) {
            continue;
        }
        let Ok(content) = fs::read_to_string(&file) else {
            continue;
        };
        let deps = extract_crate_deps(&content, &mods, owner);
        graph.entry(owner.to_owned()).or_default().extend(deps);
    }
    (mods, graph)
}

#[test]
fn top_level_rust_modules_are_strictly_acyclic() {
    let (mods, graph) = build_top_level_graph();
    let mut index = 0usize;
    let mut stack = Vec::new();
    let mut on_stack = BTreeSet::new();
    let mut indices = BTreeMap::new();
    let mut lowlink = BTreeMap::new();
    let mut sccs = Vec::new();

    #[allow(clippy::too_many_arguments)]
    fn strongconnect(
        v: &str,
        graph: &BTreeMap<String, BTreeSet<String>>,
        index: &mut usize,
        stack: &mut Vec<String>,
        on_stack: &mut BTreeSet<String>,
        indices: &mut BTreeMap<String, usize>,
        lowlink: &mut BTreeMap<String, usize>,
        sccs: &mut Vec<Vec<String>>,
    ) {
        indices.insert(v.to_owned(), *index);
        lowlink.insert(v.to_owned(), *index);
        *index += 1;
        stack.push(v.to_owned());
        on_stack.insert(v.to_owned());
        if let Some(neighbors) = graph.get(v) {
            for w in neighbors {
                if !indices.contains_key(w) {
                    strongconnect(w, graph, index, stack, on_stack, indices, lowlink, sccs);
                    let lw = lowlink[w];
                    let lv = lowlink[v];
                    lowlink.insert(v.to_owned(), lv.min(lw));
                } else if on_stack.contains(w) {
                    let iw = indices[w];
                    let lv = lowlink[v];
                    lowlink.insert(v.to_owned(), lv.min(iw));
                }
            }
        }
        if lowlink[v] == indices[v] {
            let mut comp = Vec::new();
            while let Some(w) = stack.pop() {
                on_stack.remove(&w);
                let done = w == v;
                comp.push(w);
                if done {
                    break;
                }
            }
            if comp.len() > 1 {
                sccs.push(comp);
            }
        }
    }

    for m in &mods {
        if !indices.contains_key(m) {
            strongconnect(
                m,
                &graph,
                &mut index,
                &mut stack,
                &mut on_stack,
                &mut indices,
                &mut lowlink,
                &mut sccs,
            );
        }
    }
    assert!(
        sccs.is_empty(),
        "Top-level Rust module cycles detected: {sccs:?}"
    );
}

#[test]
fn top_level_rust_tier_boundaries_hold() {
    let (_, graph) = build_top_level_graph();
    assert!(
        graph.get("foundation").is_none_or(BTreeSet::is_empty),
        "L0 foundation must not depend on any peer module: {:?}",
        graph.get("foundation")
    );
    let engines = [
        "sqlite",
        "secrets",
        "preferences",
        "file_inspection",
        "local_resources",
        "media",
        "images",
        "documents",
        "web_capture",
        "ai",
        "external_agents",
        "extensions",
        "agent_runtime",
        "dictation",
    ];
    let forbidden_for_engines = ["spaces", "voices", "backup", "desktop", "app"];
    for engine in engines {
        if let Some(deps) = graph.get(engine) {
            for target in forbidden_for_engines {
                assert!(
                    !deps.contains(target),
                    "Engine module `{engine}` must not depend on `{target}`"
                );
            }
        }
    }
    if let Some(spaces_deps) = graph.get("spaces") {
        for forbidden in ["voices", "backup", "app"] {
            assert!(
                !spaces_deps.contains(forbidden),
                "spaces must not depend on `{forbidden}`"
            );
        }
    }
}

#[test]
fn run_scheduler_contains_no_hardcoded_speech_workflow_literals() {
    let mut files = Vec::new();
    collect_rs_files(&src_root().join("spaces/runs/scheduler"), &mut files);
    let mut violations = Vec::new();
    for file in files {
        let rel = file.to_string_lossy();
        if rel.contains("/tests/") || rel.ends_with("tests.rs") {
            continue;
        }
        let content = fs::read_to_string(&file).expect("read scheduler source");
        for forbidden in [
            "speech_project_generation_v1",
            "speech_source_separation_v1",
            "speech_voice_candidate_v1",
            "speech_video_translation_v1",
            "spaces_speech_segments",
            "spaces_speech_renders",
        ] {
            if content.contains(forbidden) {
                violations.push(format!("{rel}: `{forbidden}`"));
            }
        }
    }
    assert!(
        violations.is_empty(),
        "Run scheduler must not hardcode capability workflow literals: {violations:?}"
    );
}

#[test]
fn mcp_extension_proxy_contains_no_inline_sql() {
    let proxy = fs::read_to_string(src_root().join("spaces/agent_mcp_server/extensions/proxy.rs"))
        .expect("read agent_mcp_server proxy");
    assert!(
        !proxy.contains("sqlx::query"),
        "agent_mcp_server/extensions/proxy.rs must delegate SQL to repository modules"
    );
}

#[test]
fn tauri_commands_stay_within_thin_line_budget() {
    let root = src_root();
    let mut files = Vec::new();
    collect_rs_files(&root, &mut files);
    let mut violations = Vec::new();
    for file in files {
        let Ok(content) = fs::read_to_string(&file) else {
            continue;
        };
        let lines: Vec<&str> = content.lines().collect();
        for (i, line) in lines.iter().enumerate() {
            if !line.trim().starts_with("#[tauri::command") {
                continue;
            }
            let mut fn_line = i + 1;
            while fn_line < lines.len() && !lines[fn_line].contains("fn ") {
                fn_line += 1;
            }
            if fn_line >= lines.len() {
                continue;
            }
            let mut brace = 0i32;
            let mut started = false;
            let mut end = fn_line;
            for (j, l) in lines.iter().enumerate().skip(fn_line) {
                for ch in l.chars() {
                    if ch == '{' {
                        brace += 1;
                        started = true;
                    } else if ch == '}' {
                        brace -= 1;
                    }
                }
                if started && brace == 0 {
                    end = j;
                    break;
                }
            }
            let len = end - fn_line + 1;
            if len > 40 {
                let rel = file.strip_prefix(&root).unwrap_or(&file);
                violations.push(format!("{}:{} ({len}L)", rel.display(), fn_line + 1));
            }
        }
    }
    assert!(
        violations.is_empty(),
        "#[tauri::command] handlers exceeding 40 lines: {violations:?}"
    );
}

#[test]
fn rust_non_test_nesting_depth_within_limit() {
    let root = src_root();
    let mut files = Vec::new();
    collect_rs_files(&root, &mut files);
    let mut violations = Vec::new();
    for file in files {
        let rel = file.strip_prefix(&root).unwrap_or(&file);
        let rel_str = rel.to_string_lossy();
        if rel_str.contains("/migrations/")
            || rel_str.contains("/tests/")
            || rel_str.ends_with("tests.rs")
        {
            continue;
        }
        let depth = rel.components().count();
        if depth > 5 {
            violations.push(format!("{rel_str} (depth {depth})"));
        }
    }
    assert!(
        violations.is_empty(),
        "Non-test Rust files exceeding nesting depth 5: {violations:?}"
    );
}

#[test]
fn rust_non_test_file_size_within_limit() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let roots = [
        manifest_dir.join("src"),
        manifest_dir.join("crates/inference-contracts/src"),
        manifest_dir.join("crates/inference-worker/src"),
    ];
    let mut violations = Vec::new();
    for root in roots {
        let mut files = Vec::new();
        collect_rs_files(&root, &mut files);
        for file in files {
            let rel = file.strip_prefix(manifest_dir).unwrap_or(&file);
            let rel_str = rel.to_string_lossy();
            if rel_str.contains("/migrations/")
                || rel_str.contains("/tests/")
                || rel_str.ends_with("tests.rs")
                || rel_str.ends_with("architecture_tests.rs")
            {
                continue;
            }
            let Ok(content) = fs::read_to_string(&file) else {
                continue;
            };
            let non_blank = content.lines().filter(|l| !l.trim().is_empty()).count();
            if non_blank > 350 {
                violations.push(format!("{rel_str} ({non_blank} non-blank lines)"));
            }
        }
    }
    assert!(
        violations.is_empty(),
        "Non-test Rust files exceeding 350 non-blank lines: {violations:?}"
    );
}

#[test]
fn all_registered_tauri_commands_granted_in_capabilities() {
    let cap_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("capabilities");
    let mut granted = BTreeSet::new();
    for entry in fs::read_dir(&cap_dir)
        .expect("read capabilities dir")
        .flatten()
    {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let json: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&path).expect("read capability"))
                .expect("parse capability json");
        if let Some(perms) = json.get("permissions").and_then(|v| v.as_array()) {
            for perm in perms {
                if let Some(s) = perm.as_str() {
                    granted.insert(s.to_owned());
                } else if let Some(id) = perm.get("identifier").and_then(|v| v.as_str()) {
                    granted.insert(id.to_owned());
                }
            }
        }
    }
    let mut missing = Vec::new();
    for plugin in crate::foundation::tauri_commands::NON_SPACES_PLUGINS {
        let default_perm = format!("{}:default", plugin.name);
        if plugin.allow_all_default && granted.contains(&default_perm) {
            continue;
        }
        for cmd in plugin.commands {
            let allow_perm = format!("{}:allow-{}", plugin.name, cmd.replace('_', "-"));
            if !granted.contains(&allow_perm) {
                missing.push(format!("plugin:{}|{cmd} (need {allow_perm})", plugin.name));
            }
        }
    }
    if !granted.contains("spaces:default") {
        for cmd in crate::spaces::command_registry::all_command_names() {
            let allow_perm = format!("spaces:allow-{}", cmd.replace('_', "-"));
            if !granted.contains(&allow_perm) {
                missing.push(format!("plugin:spaces|{cmd} (need {allow_perm})"));
            }
        }
    }
    assert!(
        missing.is_empty(),
        "Registered Tauri commands missing capability grants: {missing:?}"
    );
}

#[test]
fn rust_no_sibling_file_and_directory_or_single_file_mod_dirs() {
    fn walk_dirs(
        dir: &Path,
        root: &Path,
        sibling_violations: &mut Vec<String>,
        single_mod: &mut Vec<String>,
    ) {
        let Ok(entries) = fs::read_dir(dir) else {
            return;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') || name == "migrations" {
                continue;
            }
            if path
                .parent()
                .is_some_and(|p| p.join(format!("{name}.rs")).is_file())
            {
                sibling_violations.push(
                    path.strip_prefix(root)
                        .unwrap_or(&path)
                        .display()
                        .to_string(),
                );
            }
            if name != "tests" {
                let children: Vec<_> = fs::read_dir(&path)
                    .ok()
                    .into_iter()
                    .flatten()
                    .flatten()
                    .filter(|e| !e.file_name().to_string_lossy().starts_with('.'))
                    .collect();
                if children.len() == 1 && children[0].file_name() == "mod.rs" {
                    single_mod.push(
                        path.strip_prefix(root)
                            .unwrap_or(&path)
                            .display()
                            .to_string(),
                    );
                }
            }
            walk_dirs(&path, root, sibling_violations, single_mod);
        }
    }
    let root = src_root();
    let mut sibling_violations = Vec::new();
    let mut single_mod = Vec::new();
    walk_dirs(&root, &root, &mut sibling_violations, &mut single_mod);
    assert!(
        sibling_violations.is_empty(),
        "Sibling <name>.rs and <name>/ directories are forbidden: {sibling_violations:?}"
    );
    assert!(
        single_mod.is_empty(),
        "Single-file mod.rs leaf directories are forbidden (flatten to <name>.rs): {single_mod:?}"
    );
}

#[test]
fn rust_no_non_test_path_indirection() {
    let root = src_root();
    let mut files = Vec::new();
    collect_rs_files(&root, &mut files);
    let mut violations = Vec::new();
    for file in files {
        let rel = file.strip_prefix(&root).unwrap_or(&file);
        let rel_str = rel.to_string_lossy();
        if rel_str.contains("/tests/") || rel_str.ends_with("tests.rs") {
            continue;
        }
        let Ok(content) = fs::read_to_string(&file) else {
            continue;
        };
        let lines: Vec<&str> = content.lines().collect();
        let is_cfg_test = |l: &str| {
            let trimmed = l.trim();
            trimmed.starts_with("#[cfg(test") || trimmed.starts_with("#[cfg(all(test,")
        };
        for (i, line) in lines.iter().enumerate() {
            if !line.trim().starts_with("#[path") {
                continue;
            }
            let prev_is_cfg_test = i > 0 && is_cfg_test(lines[i - 1]);
            let next_is_cfg_test = i + 1 < lines.len() && is_cfg_test(lines[i + 1]);
            if !prev_is_cfg_test && !next_is_cfg_test {
                violations.push(format!("{rel_str}:{} ({})", i + 1, line.trim()));
            }
        }
    }
    assert!(
        violations.is_empty(),
        "Non-test #[path] indirection is forbidden: {violations:?}"
    );
}
