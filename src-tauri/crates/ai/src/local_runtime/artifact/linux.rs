use std::{
    fs,
    os::unix::fs::{MetadataExt, OpenOptionsExt},
};

const O_NOFOLLOW: i32 = 0x0002_0000;

pub(super) fn apply_no_follow(options: &mut fs::OpenOptions) {
    options.custom_flags(O_NOFOLLOW);
}

pub(super) fn same_file(left: &fs::Metadata, right: &fs::Metadata) -> bool {
    left.dev() == right.dev() && left.ino() == right.ino()
}

pub(in super::super) fn is_reparse_point(_metadata: &fs::Metadata) -> bool {
    false
}
