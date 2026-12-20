use std::{
    fs,
    os::windows::fs::{MetadataExt, OpenOptionsExt},
};

const FILE_FLAG_OPEN_REPARSE_POINT: u32 = 0x0020_0000;
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0000_0400;

pub(super) fn apply_no_follow(options: &mut fs::OpenOptions) {
    options.custom_flags(FILE_FLAG_OPEN_REPARSE_POINT);
}

pub(super) fn same_file(left: &fs::Metadata, right: &fs::Metadata) -> bool {
    !is_reparse_point(left)
        && !is_reparse_point(right)
        && left.file_size() == right.file_size()
        && left.last_write_time() == right.last_write_time()
}

pub(in super::super) fn is_reparse_point(metadata: &fs::Metadata) -> bool {
    metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
}
