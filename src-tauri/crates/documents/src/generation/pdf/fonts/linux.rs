use std::path::PathBuf;

use super::FontRole;

pub(super) fn font_groups() -> Vec<(FontRole, Vec<PathBuf>)> {
    vec![
        (
            FontRole::CjkSans,
            vec![
                PathBuf::from("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"),
                PathBuf::from("/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc"),
                PathBuf::from("/usr/share/fonts/google-noto-cjk/NotoSansCJK-Regular.ttc"),
            ],
        ),
        (
            FontRole::CjkSans,
            vec![
                PathBuf::from("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"),
                PathBuf::from("/usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc"),
                PathBuf::from("/usr/share/fonts/google-noto-cjk/NotoSansCJK-Bold.ttc"),
            ],
        ),
        (
            FontRole::LatinSans,
            vec![
                PathBuf::from("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
                PathBuf::from("/usr/share/fonts/TTF/DejaVuSans.ttf"),
            ],
        ),
        (
            FontRole::Mono,
            vec![
                PathBuf::from("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"),
                PathBuf::from("/usr/share/fonts/TTF/DejaVuSansMono.ttf"),
            ],
        ),
        (
            FontRole::Math,
            vec![
                PathBuf::from("/usr/share/fonts/truetype/dejavu/DejaVuMathTeXGyre.ttf"),
                PathBuf::from("/usr/share/fonts/opentype/stix/STIXTwoMath-Regular.otf"),
            ],
        ),
    ]
}
