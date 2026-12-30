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
//! 9. No inline `#[test]` / `#[tokio::test]` / `mod tests {` blocks in production Rust files (keep tests in `tests/` or `*_tests.rs`).
//! 10. Tauri Command API hygiene: no `_and_`, redundant plugin prefixes, `_async` suffix, `stream_` prefix, orphan `#[tauri::command]`, non-Channel `*_stream`, or blind `async fn` without `.await` / window mutation.

use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    path::{Path, PathBuf},
};

fn src_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("src")
}

fn workspace_rust_source_roots(manifest_dir: &Path) -> Vec<PathBuf> {
    let mut roots = vec![manifest_dir.join("src")];
    let crates_dir = manifest_dir.join("crates");
    if let Ok(entries) = fs::read_dir(&crates_dir) {
        let mut crate_srcs: Vec<PathBuf> = entries
            .flatten()
            .map(|entry| entry.path().join("src"))
            .filter(|path| path.is_dir())
            .collect();
        crate_srcs.sort();
        roots.extend(crate_srcs);
    }
    roots
}

fn collect_rs_files(dir: &Path, out: &mut Vec<PathBuf>) {
    out.extend(
        walkdir::WalkDir::new(dir)
            .into_iter()
            .filter_map(Result::ok)
            .filter(|entry| {
                !entry.file_type().is_dir()
                    && entry.path().extension().and_then(|e| e.to_str()) == Some("rs")
            })
            .map(walkdir::DirEntry::into_path),
    );
}

/// `Path` renders with `\` on Windows; normalize to `/` so literal prefix/segment
/// matching (and violation messages) behaves identically on every platform.
fn posix_rel(path: &Path, root: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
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

fn collect_brace_group_mods(
    inner: &str,
    mods: &BTreeSet<String>,
    owner: &str,
    deps: &mut BTreeSet<String>,
) {
    // Collect top-level items inside `{ a::b, c::{d, e} }` at brace depth 0.
    let mut cur = String::new();
    let mut sub_depth = 0usize;
    for ch in inner.chars() {
        match ch {
            '{' => sub_depth += 1,
            '}' => sub_depth = sub_depth.saturating_sub(1),
            ',' if sub_depth == 0 => {
                let tok = cur.trim().split("::").next().unwrap_or("").trim();
                if mods.contains(tok) && tok != owner {
                    deps.insert(tok.to_owned());
                }
                cur.clear();
            }
            _ if sub_depth == 0 => cur.push(ch),
            _ => {}
        }
    }
    let tok = cur.trim().split("::").next().unwrap_or("").trim();
    if mods.contains(tok) && tok != owner {
        deps.insert(tok.to_owned());
    }
}

fn find_matching_brace(bytes: &[u8], open_brace_idx: usize) -> usize {
    let mut j = open_brace_idx + 1;
    let mut depth = 1usize;
    while j < bytes.len() && depth > 0 {
        match bytes[j] {
            b'{' => depth += 1,
            b'}' => depth -= 1,
            _ => {}
        }
        j += 1;
    }
    j
}

fn extract_top_level_items(inner: &str) -> Vec<String> {
    let mut items = Vec::new();
    let mut cur = String::new();
    let mut depth = 0usize;
    for ch in inner.chars() {
        match ch {
            '{' => {
                depth += 1;
                cur.push(ch);
            }
            '}' => {
                depth = depth.saturating_sub(1);
                cur.push(ch);
            }
            ',' if depth == 0 => {
                items.push(std::mem::take(&mut cur));
            }
            _ => cur.push(ch),
        }
    }
    if !cur.trim().is_empty() {
        items.push(cur);
    }
    items
}

fn collect_nested_segment_deps(
    item: &str,
    sub_prefix: &str,
    mods: &BTreeSet<String>,
    owner: &str,
    deps: &mut BTreeSet<String>,
) {
    let trimmed = item.trim();
    if let Some(rest) = trimmed.strip_prefix(sub_prefix) {
        let rest = rest.trim_start();
        if let Some(inner) = rest.strip_prefix('{') {
            if let Some(close_rel) = inner.rfind('}') {
                collect_brace_group_mods(&inner[..close_rel], mods, owner, deps);
            }
        } else {
            let tok = rest
                .split(|c: char| !(c.is_ascii_alphanumeric() || c == '_'))
                .next()
                .unwrap_or("");
            if mods.contains(tok) && tok != owner {
                deps.insert(tok.to_owned());
            }
        }
    }
}

fn extract_prefixed_deps(
    src: &str,
    prefix: &str,
    mods: &BTreeSet<String>,
    owner: &str,
) -> BTreeSet<String> {
    let cleaned = strip_comments_and_strings(src);
    let mut deps = BTreeSet::new();
    let bytes = cleaned.as_bytes();
    let needle = prefix.as_bytes();
    let mut i = 0;
    while i + needle.len() < bytes.len() {
        if &bytes[i..i + needle.len()] == needle
            && (i == 0 || !(bytes[i - 1].is_ascii_alphanumeric() || bytes[i - 1] == b'_'))
        {
            let j = i + needle.len();
            if j < bytes.len() && bytes[j] == b'{' {
                let end = find_matching_brace(bytes, j);
                let inner = &cleaned[j + 1..end.saturating_sub(1)];
                collect_brace_group_mods(inner, mods, owner, &mut deps);
                i = end;
            } else {
                let mut end = j;
                while end < bytes.len()
                    && (bytes[end].is_ascii_alphanumeric() || bytes[end] == b'_')
                {
                    end += 1;
                }
                let tok = &cleaned[j..end];
                if mods.contains(tok) && tok != owner {
                    deps.insert(tok.to_owned());
                }
                i = end;
            }
        } else {
            i += 1;
        }
    }
    if let Some(sub_prefix) = prefix.strip_prefix("crate::") {
        let crate_needle = b"crate::{";
        let mut k = 0;
        while k + crate_needle.len() <= bytes.len() {
            if &bytes[k..k + crate_needle.len()] == crate_needle
                && (k == 0 || !(bytes[k - 1].is_ascii_alphanumeric() || bytes[k - 1] == b'_'))
            {
                let brace_idx = k + crate_needle.len() - 1;
                let end = find_matching_brace(bytes, brace_idx);
                let inner = &cleaned[brace_idx + 1..end.saturating_sub(1)];
                for item in extract_top_level_items(inner) {
                    collect_nested_segment_deps(&item, sub_prefix, mods, owner, &mut deps);
                }
                k = end;
            } else {
                k += 1;
            }
        }
    }
    deps
}

fn extract_crate_deps(src: &str, top_mods: &BTreeSet<String>, owner: &str) -> BTreeSet<String> {
    extract_prefixed_deps(src, "crate::", top_mods, owner)
}

fn find_sccs(
    mods: &BTreeSet<String>,
    graph: &BTreeMap<String, BTreeSet<String>>,
) -> Vec<Vec<String>> {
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

    for m in mods {
        if !indices.contains_key(m) {
            strongconnect(
                m,
                graph,
                &mut index,
                &mut stack,
                &mut on_stack,
                &mut indices,
                &mut lowlink,
                &mut sccs,
            );
        }
    }
    sccs
}

fn build_submodule_graph(
    dir: &Path,
    prefix: &str,
) -> (BTreeSet<String>, BTreeMap<String, BTreeSet<String>>) {
    let mut mods = BTreeSet::new();
    for entry in fs::read_dir(dir).expect("read module dir").flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().into_owned();
        if name == "mod.rs" || name == "tests" || name == "tests.rs" {
            continue;
        }
        if path.is_dir() {
            mods.insert(name);
        } else if let Some(stem) = name.strip_suffix(".rs") {
            mods.insert(stem.to_owned());
        }
    }
    let mut graph: BTreeMap<String, BTreeSet<String>> =
        mods.iter().map(|m| (m.clone(), BTreeSet::new())).collect();
    let mut files = Vec::new();
    collect_rs_files(dir, &mut files);
    for file in files {
        let rel = file.strip_prefix(dir).expect("relative to module dir");
        let rel_posix = posix_rel(&file, dir);
        if rel_posix.contains("/tests/")
            || rel_posix.ends_with("/tests.rs")
            || rel_posix == "tests.rs"
        {
            continue;
        }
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
        let mut deps = extract_prefixed_deps(&content, prefix, &mods, owner);
        let components: Vec<String> = rel
            .components()
            .map(|c| c.as_os_str().to_string_lossy().into_owned())
            .collect();
        let is_depth_one =
            components.len() == 1 || (components.len() == 2 && components[1] == "mod.rs");
        let is_depth_two = (components.len() == 2 && components[1] != "mod.rs")
            || (components.len() == 3 && components[2] == "mod.rs");
        if is_depth_one {
            deps.extend(extract_prefixed_deps(&content, "super::", &mods, owner));
        } else if is_depth_two {
            deps.extend(extract_prefixed_deps(
                &content,
                "super::super::",
                &mods,
                owner,
            ));
        }
        graph.entry(owner.to_owned()).or_default().extend(deps);
    }
    (mods, graph)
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
    let sccs = find_sccs(&mods, &graph);
    assert!(
        sccs.is_empty(),
        "Top-level Rust module cycles detected: {sccs:?}"
    );
}

#[test]
fn ai_submodules_are_strictly_acyclic() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let (mods, graph) = build_submodule_graph(&manifest_dir.join("crates/ai/src"), "crate::");
    let sccs = find_sccs(&mods, &graph);
    assert!(sccs.is_empty(), "ai submodule cycles detected: {sccs:?}");
}

#[test]
fn intra_spaces_top_level_modules_are_strictly_acyclic() {
    let (mods, graph) = build_submodule_graph(&src_root().join("spaces"), "crate::spaces::");
    let sccs = find_sccs(&mods, &graph);
    assert!(
        sccs.is_empty(),
        "spaces top-level submodule cycles detected: {sccs:?}"
    );
}

#[test]
fn all_rust_module_and_spaces_subtrees_are_strictly_acyclic() {
    let root = src_root();
    let mut parents: Vec<(PathBuf, String)> = Vec::new();
    for entry in fs::read_dir(&root).expect("read src root").flatten() {
        let path = entry.path();
        if path.is_dir() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if name != "spaces" {
                parents.push((path, format!("crate::{name}::")));
            }
        }
    }
    let spaces_root = root.join("spaces");
    for entry in fs::read_dir(&spaces_root)
        .expect("read spaces root")
        .flatten()
    {
        let path = entry.path();
        if path.is_dir() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if name != "tests" {
                parents.push((path, format!("crate::spaces::{name}::")));
            }
        }
    }
    let crates_root = Path::new(env!("CARGO_MANIFEST_DIR")).join("crates");
    let mut crate_parents: Vec<(String, PathBuf, String)> = Vec::new();
    for crate_entry in fs::read_dir(&crates_root)
        .expect("read crates root")
        .flatten()
    {
        let crate_src = crate_entry.path().join("src");
        if !crate_src.is_dir() {
            continue;
        }
        let crate_name = crate_entry.file_name().to_string_lossy().into_owned();
        crate_parents.push((
            format!("crates/{crate_name}::"),
            crate_src,
            "crate::".to_owned(),
        ));
    }
    crate_parents.push((
        "crates/documents::generation::".to_owned(),
        crates_root.join("documents/src/generation"),
        "crate::generation::".to_owned(),
    ));
    let mut violations = Vec::new();
    for (dir, prefix) in parents {
        let (mods, graph) = build_submodule_graph(&dir, &prefix);
        let sccs = find_sccs(&mods, &graph);
        if !sccs.is_empty() {
            violations.push(format!("{prefix}: {sccs:?}"));
        }
    }
    for (label, dir, prefix) in crate_parents {
        let (mods, graph) = build_submodule_graph(&dir, &prefix);
        let sccs = find_sccs(&mods, &graph);
        if !sccs.is_empty() {
            violations.push(format!("{label}: {sccs:?}"));
        }
    }
    assert!(
        violations.is_empty(),
        "Rust submodule cycles detected:\n{}",
        violations.join("\n")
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
        "cloud_account",
        "preferences",
        "local_resources",
        "object_storage",
        "platform_os",
        "web_capture",
        "ai",
        "external_agents",
        "extensions",
        "agent_runtime",
        "dictation",
    ];
    let forbidden_for_engines = [
        "spaces",
        "voices",
        "backup",
        "desktop",
        "local_gateway",
        "app",
    ];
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
        for forbidden in ["desktop", "voices", "backup", "local_gateway", "app"] {
            assert!(
                !spaces_deps.contains(forbidden),
                "spaces must not depend on `{forbidden}`"
            );
        }
    }
    if let Some(desktop_deps) = graph.get("desktop") {
        for forbidden in ["spaces", "voices", "backup", "local_gateway", "app"] {
            assert!(
                !desktop_deps.contains(forbidden),
                "desktop must not depend on `{forbidden}`"
            );
        }
    }
    if let Some(backup_deps) = graph.get("backup") {
        assert!(
            !backup_deps.contains("desktop"),
            "backup (L4) must not depend on `desktop`"
        );
    }
    if let Some(voices_deps) = graph.get("voices") {
        for forbidden in ["app", "desktop", "backup", "local_gateway"] {
            assert!(
                !voices_deps.contains(forbidden),
                "voices (L4) must not depend on `{forbidden}`"
            );
        }
    }
    if let Some(platform_deps) = graph.get("platform_os") {
        for forbidden in ["documents", "preferences"] {
            assert!(
                !platform_deps.contains(forbidden),
                "platform_os (L2) must not depend on `{forbidden}`"
            );
        }
    }
    if let Some(gateway_deps) = graph.get("local_gateway") {
        for forbidden in ["app", "desktop", "backup", "voices"] {
            assert!(
                !gateway_deps.contains(forbidden),
                "local_gateway (L4) must not depend on `{forbidden}`"
            );
        }
    }
}

#[test]
fn capabilities_forbid_default_wildcards() {
    let cap_dir = src_root().parent().expect("src-tauri").join("capabilities");
    for entry in fs::read_dir(&cap_dir).expect("read capabilities").flatten() {
        let path = entry.path();
        if path.extension().and_then(|ext| ext.to_str()) != Some("json") {
            continue;
        }
        let raw = fs::read_to_string(&path).expect("read capability file");
        assert!(
            !raw.contains(":default\""),
            "{}: wildcard `:default` permissions are forbidden",
            path.display()
        );
        let parsed: serde_json::Value = serde_json::from_str(&raw).expect("parse capability json");
        assert!(
            parsed.get("windows").is_none(),
            "{}: capabilities must scope via `webviews`, never `windows`",
            path.display()
        );
        assert!(
            parsed
                .get("webviews")
                .and_then(|value| value.as_array())
                .is_some_and(|arr| !arr.is_empty()),
            "{}: capabilities must declare a non-empty `webviews` scope",
            path.display()
        );
    }
}

#[test]
fn dictation_unsupported_matches_supported_commands() {
    let supported = fs::read_to_string(src_root().join("dictation/mod.rs")).expect("dictation mod");
    let unsupported =
        fs::read_to_string(src_root().join("dictation/unsupported.rs")).expect("dictation stub");
    for cmd in [
        "get_state",
        "cancel_session",
        "dismiss_transcription",
        "copy_transcription",
    ] {
        assert!(supported.contains(cmd), "dictation/mod.rs missing `{cmd}`");
        assert!(
            unsupported.contains(cmd),
            "dictation/unsupported.rs missing `{cmd}`"
        );
    }
}

#[test]
fn run_scheduler_contains_no_hardcoded_speech_workflow_literals() {
    let root = src_root();
    let mut files = Vec::new();
    collect_rs_files(&root.join("spaces/runs/scheduler"), &mut files);
    let mut violations = Vec::new();
    for file in files {
        let rel = posix_rel(&file, &root);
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
                let rel = posix_rel(&file, &root);
                violations.push(format!("{rel}:{} ({len}L)", fn_line + 1));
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
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let roots = workspace_rust_source_roots(manifest_dir);
    let mut violations = Vec::new();
    for root in roots {
        let mut files = Vec::new();
        collect_rs_files(&root, &mut files);
        for file in files {
            let rel = posix_rel(&file, &root);
            if rel.contains("/migrations/") || rel.contains("/tests/") || rel.ends_with("tests.rs")
            {
                continue;
            }
            let depth = rel.split('/').count();
            if depth > 5 {
                violations.push(format!(
                    "{} (depth {depth})",
                    posix_rel(&file, manifest_dir)
                ));
            }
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
    let roots = workspace_rust_source_roots(manifest_dir);
    let mut violations = Vec::new();
    for root in roots {
        let mut files = Vec::new();
        collect_rs_files(&root, &mut files);
        for file in files {
            let rel = posix_rel(&file, manifest_dir);
            if rel.contains("/migrations/")
                || rel.contains("/tests/")
                || rel.ends_with("tests.rs")
                || rel.ends_with("architecture_tests.rs")
            {
                continue;
            }
            let Ok(content) = fs::read_to_string(&file) else {
                continue;
            };
            let non_blank = content.lines().filter(|l| !l.trim().is_empty()).count();
            if non_blank > 350 {
                violations.push(format!("{rel} ({non_blank} non-blank lines)"));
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
    let mut expected_allow_perms = BTreeSet::new();
    let mut first_party_plugins = BTreeSet::new();
    first_party_plugins.insert("spaces");
    for plugin in crate::app::tauri_commands::NON_SPACES_PLUGINS {
        first_party_plugins.insert(plugin.name);
        let default_perm = format!("{}:default", plugin.name);
        assert!(
            !granted.contains(&default_perm),
            "First-party plugin must not use wildcard default capability: {default_perm}"
        );
        for cmd in plugin.commands {
            let allow_perm = format!("{}:allow-{}", plugin.name, cmd.replace('_', "-"));
            expected_allow_perms.insert(allow_perm.clone());
            if !granted.contains(&allow_perm) {
                missing.push(format!("plugin:{}|{cmd} (need {allow_perm})", plugin.name));
            }
        }
    }
    assert!(
        !granted.contains("spaces:default"),
        "First-party plugin must not use wildcard default capability: spaces:default"
    );
    for cmd in crate::spaces::command_registry::all_command_names() {
        let allow_perm = format!("spaces:allow-{}", cmd.replace('_', "-"));
        expected_allow_perms.insert(allow_perm.clone());
        if !granted.contains(&allow_perm) {
            missing.push(format!("plugin:spaces|{cmd} (need {allow_perm})"));
        }
    }
    assert!(
        missing.is_empty(),
        "Registered Tauri commands missing capability grants: {missing:?}"
    );
    let orphan_grants: Vec<&String> = granted
        .iter()
        .filter(|perm| {
            let Some((plugin, rest)) = perm.split_once(':') else {
                return false;
            };
            first_party_plugins.contains(plugin)
                && rest.starts_with("allow-")
                && !expected_allow_perms.contains(*perm)
        })
        .collect();
    assert!(
        orphan_grants.is_empty(),
        "Capabilities grant unregistered first-party Tauri commands: {orphan_grants:?}"
    );

    let plugin_handler_files: &[(&str, &str)] = &[
        ("desktop", "desktop/mod.rs"),
        ("backup", "backup/mod.rs"),
        ("dictation", "dictation/mod.rs"),
        ("local-resources", "app/resources.rs"),
        ("secrets", "secrets/mod.rs"),
        ("cloud-account", "cloud_account/mod.rs"),
        ("object-storage", "object_storage/mod.rs"),
        ("ai", "ai/mod.rs"),
        ("extensions", "extensions/mod.rs"),
        ("local-gateway", "local_gateway/mod.rs"),
        ("voices", "voices/mod.rs"),
    ];
    let spec_by_name: BTreeMap<&str, BTreeSet<String>> =
        crate::app::tauri_commands::NON_SPACES_PLUGINS
            .iter()
            .map(|p| (p.name, p.commands.iter().map(|c| (*c).to_owned()).collect()))
            .collect();
    assert_eq!(
        spec_by_name.len(),
        plugin_handler_files.len(),
        "plugin_handler_files must cover every entry in NON_SPACES_PLUGINS"
    );
    for (plugin_name, rel_path) in plugin_handler_files {
        let src = fs::read_to_string(src_root().join(rel_path)).expect("read plugin file");
        let cleaned = strip_comments_and_strings(&src);
        let start = cleaned
            .find("generate_handler![")
            .unwrap_or_else(|| panic!("{rel_path} missing generate_handler![...]"))
            + "generate_handler![".len();
        let end = cleaned[start..]
            .find(']')
            .unwrap_or_else(|| panic!("{rel_path} unclosed generate_handler![...]"));
        let registered: BTreeSet<String> = cleaned[start..start + end]
            .split(',')
            .map(str::trim)
            .filter(|entry| !entry.is_empty())
            .map(|entry| entry.rsplit("::").next().unwrap_or(entry).trim().to_owned())
            .collect();
        assert_eq!(
            &registered,
            &spec_by_name[plugin_name],
            "NON_SPACES_PLUGINS entry for `{plugin_name}` drifted from generate_handler! in {rel_path}"
        );
    }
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
                sibling_violations.push(posix_rel(&path, root));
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
                    single_mod.push(posix_rel(&path, root));
                }
            }
            walk_dirs(&path, root, sibling_violations, single_mod);
        }
    }
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let mut sibling_violations = Vec::new();
    let mut single_mod = Vec::new();
    for root in workspace_rust_source_roots(manifest_dir) {
        walk_dirs(
            &root,
            manifest_dir,
            &mut sibling_violations,
            &mut single_mod,
        );
    }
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
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let mut violations = Vec::new();
    for root in workspace_rust_source_roots(manifest_dir) {
        let mut files = Vec::new();
        collect_rs_files(&root, &mut files);
        for file in files {
            let rel = posix_rel(&file, manifest_dir);
            if rel.contains("/tests/") || rel.ends_with("tests.rs") {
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
                    violations.push(format!("{rel}:{} ({})", i + 1, line.trim()));
                }
            }
        }
    }
    assert!(
        violations.is_empty(),
        "Non-test #[path] indirection is forbidden: {violations:?}"
    );
}

#[test]
fn spaces_queries_and_structure_planner_boundaries_hold() {
    let root = src_root();
    let mut query_files = Vec::new();
    collect_rs_files(&root.join("spaces/queries"), &mut query_files);
    let mut violations = Vec::new();
    for file in query_files {
        let rel = posix_rel(&file, &root);
        if rel.contains("/tests/") || rel.ends_with("tests.rs") {
            continue;
        }
        let cleaned = strip_comments_and_strings(&fs::read_to_string(&file).unwrap_or_default());
        if cleaned.contains("spaces::commands") {
            violations.push(format!(
                "{rel}: queries must not depend on spaces::commands"
            ));
        }
    }
    let mut all_files = Vec::new();
    collect_rs_files(&root, &mut all_files);
    for file in all_files {
        let rel = posix_rel(&file, &root);
        if rel.starts_with("spaces/structure/")
            || rel.contains("/tests/")
            || rel.ends_with("tests.rs")
            || rel == "architecture_tests.rs"
        {
            continue;
        }
        let cleaned = strip_comments_and_strings(&fs::read_to_string(&file).unwrap_or_default());
        if cleaned.contains("structure::planner") {
            violations.push(format!(
                "{rel}: structure::planner is private to spaces/structure/"
            ));
        }
    }
    assert!(
        violations.is_empty(),
        "Spaces internal boundary violations: {violations:?}"
    );
}

const WINDOW_MUTATING_CALLS: &[&str] = &[
    ".show()",
    ".hide()",
    ".set_focus()",
    ".set_size(",
    "webview.close()",
    "webview.eval(",
    "focus_main(",
    "show_child_webview(",
    "show(&app)",
    "hide(&app",
    "navigate_main(",
    "window::resize(",
];

fn extract_tauri_command_fn_name(sig: &str) -> Option<&str> {
    let after_fn = sig.split("fn ").nth(1)?;
    let end = after_fn
        .find(|ch: char| !(ch.is_ascii_alphanumeric() || ch == '_'))
        .unwrap_or(after_fn.len());
    let name = &after_fn[..end];
    (!name.is_empty()).then_some(name)
}

#[test]
fn tauri_command_names_and_params_follow_hygiene() {
    let mut violations = Vec::new();
    let mut registered_names: BTreeSet<&str> = BTreeSet::new();
    let check_cmd = |plugin_name: &str, cmd: &str, prefix: &str, violations: &mut Vec<String>| {
        if cmd.contains("_and_") {
            violations.push(format!(
                "plugin:{plugin_name}|{cmd}: avoid compound _and_ command names"
            ));
        }
        if cmd.starts_with(prefix) {
            violations.push(format!(
                "plugin:{plugin_name}|{cmd}: redundant plugin prefix `{prefix}`"
            ));
        }
        if cmd.ends_with("_async") {
            violations.push(format!(
                "plugin:{plugin_name}|{cmd}: avoid `_async` suffix on Rust commands"
            ));
        }
        if cmd.starts_with("stream_") {
            violations.push(format!(
                "plugin:{plugin_name}|{cmd}: use `_stream` suffix instead of `stream_` prefix"
            ));
        }
        if plugin_name != "secrets" && !cmd.contains('_') {
            violations.push(format!(
                "plugin:{plugin_name}|{cmd}: use explicit `verb_object` command names"
            ));
        }
        if cmd.starts_with("load_") {
            violations.push(format!(
                "plugin:{plugin_name}|{cmd}: use `get_*`, `list_*`, or `read_*` instead of `load_*`"
            ));
        }
        if cmd.starts_with("remove_") {
            violations.push(format!(
                "plugin:{plugin_name}|{cmd}: use `delete_*` or `clear_*` instead of `remove_*`"
            ));
        }
        for suffix in [
            "_metadata",
            "_meta",
            "_info",
            "_data",
            "_wrapper",
            "_manager",
            "_helper",
            "_detail",
            "_details",
            "_result",
            "_summary",
            "_command",
        ] {
            if cmd.ends_with(suffix) {
                violations.push(format!(
                    "plugin:{plugin_name}|{cmd}: avoid generic `{suffix}` suffix on command names"
                ));
            }
        }
    };
    for plugin in crate::app::tauri_commands::NON_SPACES_PLUGINS {
        let prefix = format!("{}_", plugin.name);
        for cmd in plugin.commands {
            registered_names.insert(cmd);
            check_cmd(plugin.name, cmd, &prefix, &mut violations);
        }
    }
    for cmd in crate::spaces::command_registry::all_command_names() {
        registered_names.insert(cmd);
        check_cmd("spaces", cmd, "spaces_", &mut violations);
    }
    let root = src_root();
    let mut files = Vec::new();
    collect_rs_files(&root, &mut files);
    for file in files {
        let rel = posix_rel(&file, &root);
        if rel.contains("/tests/") || rel.ends_with("tests.rs") || rel == "architecture_tests.rs" {
            continue;
        }
        let Ok(content) = fs::read_to_string(&file) else {
            continue;
        };
        let lines: Vec<&str> = content.lines().collect();
        for (i, line) in lines.iter().enumerate() {
            if !line.trim().starts_with("#[tauri::command") {
                continue;
            }
            let mut sig = String::new();
            let mut j = i + 1;
            while j < lines.len() {
                sig.push_str(lines[j]);
                sig.push(' ');
                if lines[j].contains('{') {
                    break;
                }
                j += 1;
            }
            let fn_name = extract_tauri_command_fn_name(&sig);
            if let Some(name) = fn_name {
                if !registered_names.contains(name) {
                    violations.push(format!(
                        "{rel}:{}: orphan #[tauri::command] `{name}` is not registered in any plugin",
                        i + 1
                    ));
                }
                if name.ends_with("_stream") && !sig.contains("Channel<") {
                    violations.push(format!(
                        "{rel}:{}: `*_stream` command `{name}` must stream via tauri::ipc::Channel<T>",
                        i + 1
                    ));
                }
            }
            if let Some(open) = sig.find('(') {
                if let Some(close) = sig[open..].find(')') {
                    let params = &sig[open + 1..open + close];
                    for param in params.split(',') {
                        let mut parts = param.splitn(2, ':');
                        let name = parts.next().unwrap_or("").trim();
                        let ty = parts.next().unwrap_or("").trim();
                        let ident = name.strip_prefix("mut ").unwrap_or(name).trim();
                        if ident == "id" {
                            violations.push(format!(
                                "{rel}:{}: bare `id:` parameter on #[tauri::command]",
                                i + 1
                            ));
                        }
                        if matches!(
                            ty.trim_start_matches("Option<")
                                .trim_end_matches('>')
                                .trim(),
                            "bool"
                        ) {
                            violations.push(format!(
                                "{rel}:{}: positional boolean parameter `{ident}` on #[tauri::command]",
                                i + 1
                            ));
                        }
                    }
                }
            }
        }
    }
    assert!(
        violations.is_empty(),
        "Tauri command hygiene violations: {violations:?}"
    );
}

#[test]
fn no_legacy_permissions_dir_or_root_invoke_handler() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    assert!(
        !manifest_dir.join("permissions").exists(),
        "src-tauri/permissions/ is retired; plugins own their permissions"
    );
    let app_mod = fs::read_to_string(src_root().join("app/mod.rs")).expect("read app/mod.rs");
    let cleaned = strip_comments_and_strings(&app_mod);
    assert!(
        !cleaned.contains(".invoke_handler("),
        "src-tauri/src/app/mod.rs must register capabilities via plugins, not a root invoke_handler"
    );
}

#[test]
fn documents_ai_providers_memory_and_sql_safety_invariants_hold() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let mut violations = Vec::new();
    for root in workspace_rust_source_roots(manifest_dir) {
        let mut files = Vec::new();
        collect_rs_files(&root, &mut files);
        for file in files {
            let rel = posix_rel(&file, manifest_dir);
            if rel == "src/architecture_tests.rs" {
                continue;
            }
            let is_test = rel.contains("/tests/") || rel.ends_with("tests.rs");
            let Ok(content) = fs::read_to_string(&file) else {
                continue;
            };
            let cleaned = strip_comments_and_strings(&content);
            if cleaned.contains("GetPhysicallyInstalledSystemMemory") {
                violations.push(format!(
                    "{rel}: GetPhysicallyInstalledSystemMemory is forbidden"
                ));
            }
            if !is_test && !rel.contains("/migrations/") && cleaned.contains("sqlx::raw_sql") {
                violations.push(format!("{rel}: non-test sqlx::raw_sql is forbidden"));
            }
            if !is_test
                && (rel.starts_with("src/documents/") || rel.starts_with("crates/documents/"))
                && cleaned.contains("Options::all()")
            {
                violations.push(format!(
                    "{rel}: pulldown_cmark::Options::all() is forbidden"
                ));
            }
            if !is_test
                && rel.starts_with("crates/ai/src/providers/")
                && rel != "crates/ai/src/providers/reference_delivery.rs"
                && (cleaned.contains("upload_public_media")
                    || cleaned.contains("crate::object_storage")
                    || cleaned.contains("base64::Engine"))
            {
                violations.push(format!(
                    "{rel}: media delivery belongs to crates/ai/src/providers/reference_delivery.rs"
                ));
            }
        }
    }
    assert!(
        violations.is_empty(),
        "Rust safety/ownership invariant violations: {violations:?}"
    );
}

#[test]
fn cargo_dependency_boundaries_hold() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let parse_dep_names = |content: &str| -> BTreeSet<String> {
        let mut in_deps = false;
        let mut names = BTreeSet::new();
        for line in content.lines() {
            let trimmed = line.trim();
            if trimmed.starts_with('[') {
                in_deps = trimmed == "[dependencies]"
                    || trimmed == "[dev-dependencies]"
                    || trimmed == "[build-dependencies]"
                    || trimmed.ends_with(".dependencies]");
                continue;
            }
            if !in_deps || trimmed.is_empty() || trimmed.starts_with('#') {
                continue;
            }
            if let Some((key, _)) = trimmed.split_once('=') {
                names.insert(key.trim().to_owned());
            }
        }
        names
    };
    let assert_crate_forbids = |rel_toml: &str, forbidden: &[&str]| {
        let content = fs::read_to_string(manifest_dir.join(rel_toml))
            .unwrap_or_else(|error| panic!("read {rel_toml}: {error}"));
        let deps = parse_dep_names(&content);
        for dep in forbidden {
            assert!(
                !deps.contains(*dep),
                "{rel_toml} must not depend on `{dep}`"
            );
        }
    };
    // Dynamic workspace-wide invariants across every crate under src-tauri/crates/*/
    let crates_root = manifest_dir.join("crates");
    for entry in fs::read_dir(&crates_root)
        .expect("read crates dir")
        .flatten()
    {
        let crate_dir = entry.path();
        let toml_path = crate_dir.join("Cargo.toml");
        if !toml_path.is_file() {
            continue;
        }
        let rel_toml = posix_rel(&toml_path, manifest_dir);
        let content = fs::read_to_string(&toml_path)
            .unwrap_or_else(|error| panic!("read {rel_toml}: {error}"));
        let deps = parse_dep_names(&content);
        assert!(
            !deps.contains("tauri"),
            "{rel_toml} must never depend on `tauri` (keep Tauri confined to host shell)"
        );
        for required in [
            "version.workspace = true",
            "edition.workspace = true",
            "rust-version.workspace = true",
            "workspace = true",
        ] {
            assert!(
                content.contains(required),
                "{rel_toml} must inherit workspace metadata (`{required}`)"
            );
        }
        let build_rs = crate_dir.join("build.rs");
        if build_rs.is_file() {
            let build_content = fs::read_to_string(&build_rs).unwrap_or_default();
            assert!(
                !build_content.contains("../../src/"),
                "{} must not reverse-reference host `../../src/`",
                posix_rel(&build_rs, manifest_dir)
            );
        }
        let crate_src = crate_dir.join("src");
        if crate_src.is_dir() {
            let mut crate_files = Vec::new();
            collect_rs_files(&crate_src, &mut crate_files);
            for file in crate_files {
                let rel = posix_rel(&file, manifest_dir);
                if rel.contains("/tests/") || rel.ends_with("tests.rs") {
                    continue;
                }
                let src_content = fs::read_to_string(&file).unwrap_or_default();
                assert!(
                    !src_content.contains("../../src/"),
                    "{rel} must not reverse-reference host `../../src/`"
                );
            }
        }
    }

    assert_crate_forbids("crates/inference-worker/Cargo.toml", &["sqlx", "lancedb"]);
    assert_crate_forbids(
        "crates/foundation/Cargo.toml",
        &[
            "tauri", "axum", "ring", "rmcp", "reqwest", "sqlx", "lancedb",
        ],
    );
    assert_crate_forbids(
        "crates/outbound-http/Cargo.toml",
        &["tauri", "axum", "ring", "rmcp", "sqlx", "lancedb"],
    );
    assert_crate_forbids(
        "crates/local-http/Cargo.toml",
        &["tauri", "sqlx", "lancedb"],
    );
    assert_crate_forbids(
        "crates/documents/Cargo.toml",
        &[
            "tauri",
            "knovum-outbound-http",
            "knovum-local-http",
            "axum",
            "ring",
            "rmcp",
            "reqwest",
            "sqlx",
            "lancedb",
        ],
    );
    assert_crate_forbids(
        "crates/external-agents/Cargo.toml",
        &[
            "tauri",
            "knovum-local-http",
            "axum",
            "ring",
            "rmcp",
            "sqlx",
            "lancedb",
        ],
    );
    assert_crate_forbids(
        "crates/local-resources/Cargo.toml",
        &[
            "tauri",
            "knovum-local-http",
            "axum",
            "rmcp",
            "sqlx",
            "lancedb",
        ],
    );
    assert_crate_forbids(
        "crates/media/Cargo.toml",
        &[
            "tauri",
            "knovum-outbound-http",
            "knovum-local-http",
            "axum",
            "ring",
            "rmcp",
            "reqwest",
            "sqlx",
            "lancedb",
        ],
    );
    assert_crate_forbids(
        "crates/sqlite/Cargo.toml",
        &[
            "tauri",
            "knovum-outbound-http",
            "knovum-local-http",
            "axum",
            "ring",
            "rmcp",
            "reqwest",
            "lancedb",
        ],
    );
    assert_crate_forbids(
        "crates/vector-index/Cargo.toml",
        &[
            "tauri",
            "knovum-outbound-http",
            "knovum-local-http",
            "axum",
            "ring",
            "rmcp",
            "sqlx",
        ],
    );
    assert_crate_forbids(
        "crates/extensions/Cargo.toml",
        &["tauri", "knovum-local-http", "lancedb", "genai"],
    );
    assert_crate_forbids(
        "crates/ai/Cargo.toml",
        &[
            "tauri",
            "knovum-local-http",
            "axum",
            "rmcp",
            "lancedb",
            "gix",
        ],
    );
    assert_crate_forbids(
        "crates/spaces-db/Cargo.toml",
        &[
            "tauri",
            "knovum-outbound-http",
            "knovum-local-http",
            "knovum-vector-index",
            "knovum-ai",
            "knovum-extensions",
            "lancedb",
            "genai",
            "gix",
        ],
    );
    assert_crate_forbids(
        "crates/spaces-knowledge/Cargo.toml",
        &[
            "tauri",
            "knovum-local-http",
            "knovum-extensions",
            "lancedb",
            "arrow-array",
            "arrow-schema",
            "gix",
            "genai",
        ],
    );

    let host_toml =
        fs::read_to_string(manifest_dir.join("Cargo.toml")).expect("read host Cargo.toml");
    let mut in_unconditional_deps = false;
    let mut violations = Vec::new();
    for line in host_toml.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('[') {
            in_unconditional_deps = trimmed == "[dependencies]";
            continue;
        }
        if !in_unconditional_deps || trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let crate_name = trimmed.split('=').next().unwrap_or("").trim();
        if crate_name.starts_with("objc2")
            || matches!(
                crate_name,
                "windows"
                    | "windows-sys"
                    | "core-graphics"
                    | "docx-rs"
                    | "typst-as-lib"
                    | "typst-layout"
                    | "typst-pdf"
                    | "office_oxide"
                    | "pdf-inspector"
                    | "tar"
                    | "flate2"
                    | "knovum-inference-runtime"
                    | "knovum-media-runtime"
                    | "lancedb"
                    | "arrow-array"
                    | "arrow-schema"
                    | "knovum-vector-index"
                    | "gix"
                    | "sse-stream"
                    | "yaml-rust2"
                    | "iri-string"
                    | "unicode-normalization"
                    | "genai"
            )
        {
            violations.push(crate_name.to_owned());
        }
    }
    assert!(
        violations.is_empty(),
        "Host [dependencies] contains target-gated or extracted-crate-only dependencies: {violations:?}"
    );
}

#[test]
fn window_mutating_tauri_commands_are_async() {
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
            if fn_line >= lines.len() || lines[fn_line].contains("async fn ") {
                continue;
            }
            let mut brace = 0i32;
            let mut started = false;
            let mut body = String::new();
            for l in lines.iter().skip(fn_line) {
                body.push_str(l);
                body.push('\n');
                for ch in l.chars() {
                    if ch == '{' {
                        brace += 1;
                        started = true;
                    } else if ch == '}' {
                        brace -= 1;
                    }
                }
                if started && brace == 0 {
                    break;
                }
            }
            let cleaned = strip_comments_and_strings(&body);
            if WINDOW_MUTATING_CALLS
                .iter()
                .any(|call| cleaned.contains(call))
            {
                let rel = posix_rel(&file, &root);
                violations.push(format!("{rel}:{}", fn_line + 1));
            }
        }
    }
    assert!(
        violations.is_empty(),
        "Sync #[tauri::command] mutating window state can deadlock WebView2 (make async): {violations:?}"
    );
}

#[test]
fn async_tauri_commands_justify_async_keyword() {
    let root = src_root();
    let mut files = Vec::new();
    collect_rs_files(&root, &mut files);
    let mut violations = Vec::new();
    for file in files {
        let rel = posix_rel(&file, &root);
        if rel.contains("/tests/") || rel.ends_with("tests.rs") || rel == "architecture_tests.rs" {
            continue;
        }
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
            if fn_line >= lines.len() || !lines[fn_line].contains("async fn ") {
                continue;
            }
            let mut brace = 0i32;
            let mut started = false;
            let mut body = String::new();
            for l in lines.iter().skip(fn_line) {
                body.push_str(l);
                body.push('\n');
                for ch in l.chars() {
                    if ch == '{' {
                        brace += 1;
                        started = true;
                    } else if ch == '}' {
                        brace -= 1;
                    }
                }
                if started && brace == 0 {
                    break;
                }
            }
            let cleaned = strip_comments_and_strings(&body);
            let awaits = cleaned.contains(".await") || cleaned.contains("tokio::select!");
            let mutates_window = WINDOW_MUTATING_CALLS
                .iter()
                .any(|call| cleaned.contains(call));
            if !awaits && !mutates_window {
                violations.push(format!("{rel}:{}", fn_line + 1));
            }
        }
    }
    assert!(
        violations.is_empty(),
        "#[tauri::command] marked `async fn` without `.await` or window/webview mutation (drop `async` or offload blocking I/O): {violations:?}"
    );
}

#[test]
fn rust_no_inline_tests_in_production_files() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let roots = workspace_rust_source_roots(manifest_dir);
    let mut violations = Vec::new();
    for root in roots {
        let mut files = Vec::new();
        collect_rs_files(&root, &mut files);
        for file in files {
            let rel = posix_rel(&file, manifest_dir);
            if rel.contains("/migrations/")
                || rel.contains("/tests/")
                || rel.ends_with("tests.rs")
                || rel.ends_with("architecture_tests.rs")
            {
                continue;
            }
            let Ok(content) = fs::read_to_string(&file) else {
                continue;
            };
            let cleaned = strip_comments_and_strings(&content);
            for (idx, line) in cleaned.lines().enumerate() {
                let trimmed = line.trim();
                let has_inline_test_attr =
                    trimmed.starts_with("#[test]") || trimmed.starts_with("#[tokio::test");
                let has_inline_tests_mod = trimmed.contains("mod tests {")
                    || trimmed.ends_with("mod tests{")
                    || trimmed.contains("mod test {");
                if has_inline_test_attr || has_inline_tests_mod {
                    violations.push(format!("{rel}:{}", idx + 1));
                    break;
                }
            }
        }
    }
    assert!(
        violations.is_empty(),
        "Inline tests in production Rust files are forbidden; extract to tests/<name>.rs or <name>_tests.rs via #[cfg(test)] #[path = ...] mod tests;: {violations:?}"
    );
}

#[test]
fn space_actions_and_mcp_tools_enforce_naming_casing_schema_and_one_canonical_way() {
    use crate::spaces::actions::{
        self,
        discovery::{
            self, AgentSurface, ConfiguredMedia, ExternalMcpAccessLevel, ExternalMcpPolicy,
        },
        SpaceActionExecutionMode, SpaceActionImpact,
    };
    use crate::spaces::agent_mcp_server::SpaceMcpServer;

    fn is_camel_case_key(key: &str) -> bool {
        let mut chars = key.chars();
        let Some(first) = chars.next() else {
            return false;
        };
        first.is_ascii_lowercase() && chars.all(|ch| ch.is_ascii_alphanumeric())
    }

    fn is_typed_schema(schema: &serde_json::Value) -> bool {
        let Some(obj) = schema.as_object() else {
            return false;
        };
        obj.contains_key("type")
            || obj.contains_key("anyOf")
            || obj.contains_key("oneOf")
            || obj.contains_key("allOf")
            || obj.contains_key("$ref")
            || obj.contains_key("enum")
            || obj.contains_key("const")
    }

    fn check_properties_camel_and_typed(
        owner: &str,
        schema: &serde_json::Value,
        allow_untyped_map_keys: &[&str],
        violations: &mut Vec<String>,
    ) {
        let Some(props) = schema
            .get("properties")
            .and_then(serde_json::Value::as_object)
        else {
            return;
        };
        for (key, prop_schema) in props {
            if !is_camel_case_key(key) {
                violations.push(format!("{owner}: property '{key}' must be camelCase"));
            }
            if !allow_untyped_map_keys.contains(&key.as_str()) && !is_typed_schema(prop_schema) {
                violations.push(format!(
                    "{owner}: property '{key}' has an untyped schema (no Value black boxes)"
                ));
            }
        }
    }

    let mut violations = Vec::new();
    let mut action_ids = BTreeSet::new();
    let both_media = ConfiguredMedia {
        image: true,
        video: true,
    };
    let ext_rw = ExternalMcpPolicy {
        client_id: "arch-check".into(),
        client_name: "ArchCheck".into(),
        access_level: ExternalMcpAccessLevel::ReadWrite,
        allowed_space_ids: None,
    };

    for def in actions::definitions() {
        if !action_ids.insert(def.id) {
            violations.push(format!("duplicate SpaceAction id: {}", def.id));
        }
        if !def
            .id
            .chars()
            .all(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit() || ch == '-')
        {
            violations.push(format!(
                "SpaceAction '{}' must be lowercase kebab-case",
                def.id
            ));
        }
        if def.id.starts_with("list-space-")
            || def.id.starts_with("query-space-")
            || def.id.starts_with("invoke-space-")
            || def.id.starts_with("edit-space-")
        {
            violations.push(format!(
                "SpaceAction '{}' must not carry a redundant space- verb prefix",
                def.id
            ));
        }
        if discovery::summary(def.id) == discovery::FALLBACK_SUMMARY {
            violations.push(format!(
                "SpaceAction '{}' is missing a discovery summary",
                def.id
            ));
        }
        if def.impact == SpaceActionImpact::ReadOnly
            && def.execution_mode != SpaceActionExecutionMode::Immediate
        {
            violations.push(format!(
                "ReadOnly SpaceAction '{}' must use Immediate execution mode",
                def.id
            ));
        }
        match def.execution_mode {
            SpaceActionExecutionMode::Immediate => {
                if !crate::spaces::action_execution::has_immediate_handler(def.id) {
                    violations.push(format!(
                        "Immediate SpaceAction '{}' has no registered executor",
                        def.id
                    ));
                }
            }
            SpaceActionExecutionMode::Durable => {
                if !crate::spaces::derivation::action_execution::has_handler(def.id) {
                    violations.push(format!(
                        "Durable SpaceAction '{}' has no registered handler",
                        def.id
                    ));
                }
            }
        }

        let schema = actions::parameter_schema(def);
        if schema.get("type").and_then(serde_json::Value::as_str) != Some("object") {
            violations.push(format!(
                "SpaceAction '{}' schema type must be object",
                def.id
            ));
        }
        if schema.get("additionalProperties") != Some(&serde_json::Value::Bool(false)) {
            violations.push(format!(
                "SpaceAction '{}' schema must set additionalProperties=false",
                def.id
            ));
        }
        check_properties_camel_and_typed(def.id, &schema, &[], &mut violations);
    }

    // One Canonical Way: verify actual projected Built-in Agent & MCP tool surfaces against Tier 1 / Tier 2.
    let builtin_catalog =
        crate::spaces::conversations::project_builtin_tools().expect("Built-in Agent catalog");
    let builtin_wire_names: BTreeSet<String> = builtin_catalog
        .tools
        .iter()
        .map(|tool| tool.name.clone())
        .collect();
    let mcp_names: BTreeSet<String> = SpaceMcpServer::tool_router()
        .list_all()
        .into_iter()
        .map(|tool| tool.name.into_owned())
        .collect();
    for def in actions::definitions() {
        let wire = discovery::wire_name(def);
        if discovery::is_tier_one(def, AgentSurface::Builtin) {
            if !builtin_wire_names.contains(&wire) {
                violations.push(format!(
                    "Tier 1 Built-in SpaceAction '{}' missing direct tool '{wire}'",
                    def.id
                ));
            }
        } else if builtin_wire_names.contains(&wire) {
            violations.push(format!(
                "Non-Tier-1 SpaceAction '{}' must not be exposed as direct Built-in tool '{wire}'",
                def.id
            ));
        }
        let mcp_surface = AgentSurface::ExternalMcp(&ext_rw);
        if discovery::is_tier_one(def, mcp_surface) {
            if !mcp_names.contains(&wire) {
                violations.push(format!(
                    "Tier 1 MCP SpaceAction '{}' missing direct tool '{wire}'",
                    def.id
                ));
            }
        } else if mcp_names.contains(&wire) {
            violations.push(format!(
                "Tier 2 / CanvasOnly SpaceAction '{}' must not be exposed as direct MCP tool '{wire}'",
                def.id
            ));
        }
    }
    let _ = both_media;

    // MCP tools: consistent snake_case tool names, no redundant space_ prefixes, camelCase params.
    let mut seen_mcp_names = BTreeSet::new();
    for tool in SpaceMcpServer::tool_router().list_all() {
        let name = tool.name.as_ref();
        if !seen_mcp_names.insert(name.to_owned()) {
            violations.push(format!("duplicate MCP tool name: {name}"));
        }
        if !name
            .chars()
            .all(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit() || ch == '_')
        {
            violations.push(format!("MCP tool '{name}' must be lowercase snake_case"));
        }
        if name.starts_with("list_space_")
            || name.starts_with("query_space_")
            || name.starts_with("invoke_space_")
        {
            violations.push(format!(
                "MCP tool '{name}' must not carry a redundant space_ prefix"
            ));
        }
        let schema_value = serde_json::Value::Object((*tool.input_schema).clone());
        check_properties_camel_and_typed(name, &schema_value, &[], &mut violations);
    }

    // Guard against hardcoded external allowlist drift in agent_mcp_server.
    let mut mcp_files = Vec::new();
    collect_rs_files(&src_root().join("spaces/agent_mcp_server"), &mut mcp_files);
    for file in mcp_files {
        let rel = posix_rel(&file, &src_root());
        if rel.contains("/tests/") || rel.ends_with("tests.rs") {
            continue;
        }
        let cleaned = strip_comments_and_strings(&fs::read_to_string(&file).unwrap_or_default());
        for forbidden in ["EXTERNAL_WRITE_ACTIONS", "EXTERNAL_ONLY_TOOLS"] {
            if cleaned.contains(forbidden) {
                violations.push(format!(
                    "{rel}: hardcoded allowlist '{forbidden}' is forbidden; project declaratively via AgentSurface x ExternalMcpPolicy"
                ));
            }
        }
    }

    assert!(
        violations.is_empty(),
        "SpaceAction / MCP contract violations: {violations:?}"
    );
}

#[test]
fn rust_module_and_file_names_follow_domain_naming() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let roots = workspace_rust_source_roots(manifest_dir);
    const BANNED_DIRS: &[&str] = &[
        "utils",
        "util",
        "helpers",
        "helper",
        "common",
        "misc",
        "info",
        "management",
        "data",
        "service",
        "services",
        "platform",
        "application",
        "domain",
        "infrastructure",
        "types",
        "core",
        "shared",
        "metadata",
        "meta",
        "wrapper",
        "container",
    ];
    const BANNED_EXACT_STEMS: &[&str] = &[
        "utils", "util", "helpers", "helper", "common", "misc", "info", "data", "meta", "metadata",
        "service", "services", "manager", "managers", "wrapper", "wrappers", "detail", "details",
        "items", "summary", "result",
    ];
    const BANNED_SUFFIXES: &[&str] = &[
        "_service",
        "_services",
        "_helper",
        "_helpers",
        "_util",
        "_utils",
        "_manager",
        "_managers",
        "_wrapper",
        "_wrappers",
        "_common",
        "_misc",
        "_info",
        "_data",
        "_meta",
        "_metadata",
        "_detail",
        "_details",
        "_items",
        "_summary",
    ];
    const BANNED_PREFIXES: &[&str] = &["metadata_", "common_", "base_", "core_"];

    let mut violations = Vec::new();
    for root in roots {
        for entry in walkdir::WalkDir::new(&root)
            .into_iter()
            .filter_map(Result::ok)
        {
            let path = entry.path();
            let rel = posix_rel(path, manifest_dir);
            if rel.contains("/migrations/")
                || rel.contains("/tests/")
                || rel.ends_with("/tests")
                || rel.ends_with("tests.rs")
                || rel.ends_with("architecture_tests.rs")
                || rel == "crates/inference-worker/src/speech/moss_tts/metadata.rs"
            {
                continue;
            }
            if entry.file_type().is_dir() {
                if let Some(name) = path.file_name().and_then(|s| s.to_str()) {
                    if BANNED_DIRS.contains(&name) {
                        violations.push(format!("{rel}: forbidden generic directory '{name}'"));
                    }
                }
            } else if path.extension().and_then(|e| e.to_str()) == Some("rs") {
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    if matches!(stem, "mod" | "lib" | "main") {
                        continue;
                    }
                    if BANNED_EXACT_STEMS.contains(&stem)
                        || BANNED_SUFFIXES.iter().any(|s| stem.ends_with(s))
                        || BANNED_PREFIXES.iter().any(|p| stem.starts_with(p))
                    {
                        violations.push(format!("{rel}: forbidden generic module name '{stem}'"));
                    }
                }
            }
        }
    }
    assert!(
        violations.is_empty(),
        "Rust directory/file naming violations: {violations:?}"
    );
}
