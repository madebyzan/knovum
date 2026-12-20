fn main() {
    println!("cargo:rerun-if-changed=../../src/spaces/db/migrations");
}
