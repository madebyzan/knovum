use super::{rejection, PathRejection};

/// Every case the extension package reader rejected, plus every case the backup reader rejected,
/// so one table covers both former call sites.
const STRUCTURE: &[&str] = &[
    "",
    "/absolute.wav",
    "../escape",
    "a/../../b",
    "./a",
    "a/./b/../c",
    "a\\b",
    "C:Users",
    "a:b",
    "a\u{0}b",
    "a\nb",
    "a\tb",
    "a//b",
    "a/",
    "/a",
    "report?.pdf",
    "archive.zip?",
    "star*.md",
    "quote\".md",
    "angle<.md",
    "angle>.md",
    "pipe|.md",
];

const PORTABILITY: &[&str] = &[
    "a.", "a ", "dir./x", "dir /x", "CON", "con.txt", "PRN.log", "AUX", "nul.md", "COM1",
    "com1.wav", "COM9.x", "LPT1", "lpt4.wav", "dir/COM1",
];

/// Names that look hostile but are ordinary files. A four-byte stem whose second character is a
/// multi-byte character is included: the backup copy sliced `&stem[..3]`, which panics there.
const ACCEPTED: &[&str] = &[
    "a",
    "notes.md",
    "a/b/c.txt",
    "dir/entry.wav",
    "COM",
    "COM0",
    "COM10",
    "com1a",
    "C1OM",
    "co1m",
    "LPT",
    "LPT0",
    "LPT10",
    "a.b.c",
    "dossier €.wav",
    "a€",
    "COM €",
    "assist.md",
    "resume",
    "1.dot.in.the.middle",
];

#[test]
fn structural_paths_are_rejected_by_shape() {
    for path in STRUCTURE {
        assert_eq!(
            rejection(path),
            Some(PathRejection::Structure),
            "expected a structural rejection for {path:?}"
        );
    }
}

#[test]
fn windows_unusable_names_are_rejected_for_portability() {
    for path in PORTABILITY {
        assert_eq!(
            rejection(path),
            Some(PathRejection::Portability),
            "expected a portability rejection for {path:?}"
        );
    }
}

#[test]
fn ordinary_relative_paths_are_accepted() {
    for path in ACCEPTED {
        assert_eq!(rejection(path), None, "expected {path:?} to be accepted");
    }
}
