#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
mod unsupported;
#[cfg(target_os = "windows")]
mod windows;

#[cfg(target_os = "linux")]
use linux as os;
#[cfg(target_os = "macos")]
use macos as os;
#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
use unsupported as os;
#[cfg(target_os = "windows")]
use windows as os;

use std::path::Path;

use fontdb::Database;

pub(super) struct VerifiedFonts {
    pub files: Vec<Vec<u8>>,
    pub sans_families: Vec<String>,
    pub mono_families: Vec<String>,
    pub math_families: Vec<String>,
    pub has_cjk: bool,
}

#[derive(Clone, Copy)]
pub(super) enum FontRole {
    CjkSans,
    LatinSans,
    Mono,
    Math,
}

/// Loads a focused set of public platform UI, CJK, monospace, and math fonts and verifies every
/// candidate file through `fontdb` so unparseable/reserved system files are never accepted.
pub(super) fn load_verified_fonts() -> VerifiedFonts {
    let mut files = Vec::new();
    let mut sans_families = Vec::new();
    let mut mono_families = Vec::new();
    let mut math_families = Vec::new();
    let mut has_cjk = false;

    for (role, candidates) in os::font_groups() {
        for path in candidates {
            let Ok(bytes) = std::fs::read(&path) else {
                continue;
            };
            let families = inspect_font_families(&bytes);
            if families.is_empty() {
                continue;
            }
            match role {
                FontRole::CjkSans => {
                    has_cjk = true;
                    extend_unique(&mut sans_families, families);
                }
                FontRole::LatinSans => extend_unique(&mut sans_families, families),
                FontRole::Mono => extend_unique(&mut mono_families, families),
                FontRole::Math => extend_unique(&mut math_families, families),
            }
            files.push(bytes);
            break;
        }
    }

    VerifiedFonts {
        files,
        sans_families,
        mono_families,
        math_families,
        has_cjk,
    }
}

fn inspect_font_families(bytes: &[u8]) -> Vec<String> {
    let mut db = Database::new();
    db.load_font_data(bytes.to_vec());
    let mut families = Vec::new();
    for face in db.faces() {
        for (name, _) in &face.families {
            if !name.is_empty() && !name.starts_with('.') && !families.contains(name) {
                families.push(name.clone());
            }
        }
    }
    families
}

fn extend_unique(target: &mut Vec<String>, items: Vec<String>) {
    for item in items {
        if !target.contains(&item) {
            target.push(item);
        }
    }
}

pub(super) fn uses_custom_font(source: &str, bundle: &VerifiedFonts) -> bool {
    let mut rest = source;
    while let Some((_, after)) = rest.split_once("font: \"") {
        let Some((family, next)) = after.split_once('"') else {
            break;
        };
        if !is_known_family(family, bundle) {
            return true;
        }
        rest = next;
    }
    false
}

fn is_known_family(family: &str, bundle: &VerifiedFonts) -> bool {
    let trimmed = family.trim();
    if trimmed.eq_ignore_ascii_case("monospace")
        || trimmed.eq_ignore_ascii_case("courier new")
        || Path::new(family).is_absolute()
    {
        return true;
    }
    bundle
        .sans_families
        .iter()
        .chain(&bundle.mono_families)
        .chain(&bundle.math_families)
        .any(|known| known.eq_ignore_ascii_case(trimmed))
}

pub(super) fn typst_font_preamble(bundle: &VerifiedFonts) -> String {
    let mut sans = vec![knovum_foundation_core::system_font::SYSTEM_SANS_FAMILY.to_owned()];
    extend_unique(&mut sans, bundle.sans_families.clone());
    extend_unique(
        &mut sans,
        vec![
            "Hiragino Sans GB".into(),
            "Heiti SC".into(),
            "Helvetica".into(),
            "Segoe UI".into(),
            "DejaVu Sans".into(),
        ],
    );

    let mut mono = bundle.mono_families.clone();
    extend_unique(
        &mut mono,
        vec![
            "Menlo".into(),
            "Consolas".into(),
            "DejaVu Sans Mono".into(),
            "Courier New".into(),
        ],
    );

    let mut math = bundle.math_families.clone();
    extend_unique(
        &mut math,
        vec![
            "STIX Two Math".into(),
            "Cambria Math".into(),
            "New Computer Modern Math".into(),
        ],
    );

    format!(
        "#set text(font: ({}), size: 10.5pt)\n\
         #show raw: set text(font: ({}))\n\
         #show math.equation: set text(font: ({}))\n",
        format_family_list(&sans),
        format_family_list(&mono),
        format_family_list(&math),
    )
}

fn format_family_list(families: &[String]) -> String {
    families
        .iter()
        .map(|name| super::source::string(name))
        .collect::<Vec<_>>()
        .join(", ")
}
