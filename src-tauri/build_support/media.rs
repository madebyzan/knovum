pub(crate) fn configure() {
    std::env::var_os("DEP_KNOVUM_MEDIA_LIBRARIES_DIRECTORY")
        .expect("Cargo must prepare qualified FFmpeg");
}
