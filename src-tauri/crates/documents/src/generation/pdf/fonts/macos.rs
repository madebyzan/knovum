use std::path::PathBuf;

use super::FontRole;

pub(super) fn font_groups() -> Vec<(FontRole, Vec<PathBuf>)> {
    vec![
        (
            FontRole::CjkSans,
            vec![
                PathBuf::from("/System/Library/Fonts/PingFang.ttc"),
                PathBuf::from("/System/Library/Fonts/Hiragino Sans GB.ttc"),
                PathBuf::from("/System/Library/Fonts/STHeiti Medium.ttc"),
                PathBuf::from("/System/Library/Fonts/STHeiti Light.ttc"),
            ],
        ),
        (
            FontRole::LatinSans,
            vec![
                PathBuf::from("/System/Library/Fonts/Helvetica.ttc"),
                PathBuf::from("/System/Library/Fonts/HelveticaNeue.ttc"),
            ],
        ),
        (
            FontRole::Mono,
            vec![
                PathBuf::from("/System/Library/Fonts/Menlo.ttc"),
                PathBuf::from("/System/Library/Fonts/Monaco.ttf"),
            ],
        ),
        (
            FontRole::Math,
            vec![
                PathBuf::from("/System/Library/Fonts/Supplemental/STIXTwoMath.otf"),
                PathBuf::from("/System/Library/Fonts/Apple Symbols.ttf"),
            ],
        ),
    ]
}
