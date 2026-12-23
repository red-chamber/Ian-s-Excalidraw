fn main() {
    println!("cargo:rerun-if-changed=../../public/favicon.ico");
    tauri_build::build();
}
