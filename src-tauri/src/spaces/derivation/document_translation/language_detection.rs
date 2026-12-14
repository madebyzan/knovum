/// Lightweight script-based source language detector for metadata output and diagnostics.
pub(crate) fn detect_source_language(text: &str) -> Option<&'static str> {
    let mut han = 0usize;
    let mut kana = 0usize;
    let mut hangul = 0usize;
    let mut cyrillic = 0usize;
    let mut arabic = 0usize;
    let mut latin = 0usize;

    for ch in text.chars().take(6_000) {
        match ch as u32 {
            0x3040..=0x30FF | 0x31F0..=0x31FF => kana += 1,
            0xAC00..=0xD7AF | 0x1100..=0x11FF => hangul += 1,
            0x4E00..=0x9FFF | 0x3400..=0x4DBF => han += 1,
            0x0400..=0x04FF => cyrillic += 1,
            0x0600..=0x06FF => arabic += 1,
            0x0041..=0x005A | 0x0061..=0x007A => latin += 1,
            _ => {}
        }
    }

    if kana >= 4 {
        return Some("ja");
    }
    if hangul >= 4 {
        return Some("ko");
    }
    if han >= 6 && han * 3 >= latin {
        return Some("zh-CN");
    }
    if cyrillic >= 8 && cyrillic >= latin {
        return Some("ru");
    }
    if arabic >= 8 && arabic >= latin {
        return Some("ar");
    }
    if latin >= 12 {
        return Some("en");
    }
    None
}
