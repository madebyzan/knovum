fn main() {
    println!("cargo:rerun-if-changed=../../src/ai/usage/migrations");
    println!("cargo:rustc-check-cfg=cfg(knovum_supported_desktop)");
    let os = std::env::var("CARGO_CFG_TARGET_OS").expect("Cargo target OS");
    let arch = std::env::var("CARGO_CFG_TARGET_ARCH").expect("Cargo target architecture");
    if matches!(
        (os.as_str(), arch.as_str()),
        ("macos", "aarch64" | "x86_64") | ("windows", "x86_64")
    ) {
        println!("cargo:rustc-cfg=knovum_supported_desktop");
    }
}
