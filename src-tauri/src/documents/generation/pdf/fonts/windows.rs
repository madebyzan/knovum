use std::path::PathBuf;

use super::FontRole;

pub(super) fn font_groups() -> Vec<(FontRole, Vec<PathBuf>)> {
    let root = std::env::var_os("WINDIR")
        .or_else(|| std::env::var_os("SYSTEMROOT"))
        .map_or_else(|| PathBuf::from(r"C:\Windows"), PathBuf::from)
        .join("Fonts");
    let font = |name: &str| root.join(name);
    vec![
        (FontRole::CjkSans, vec![font("msyh.ttc")]),
        (FontRole::CjkSans, vec![font("msyhbd.ttc")]),
        (FontRole::LatinSans, vec![font("segoeui.ttf")]),
        (FontRole::LatinSans, vec![font("segoeuib.ttf")]),
        (FontRole::Mono, vec![font("consola.ttf")]),
        (FontRole::Math, vec![font("cambria.ttc")]),
    ]
}
