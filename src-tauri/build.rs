fn main() {
    println!("cargo:rerun-if-changed=src/host.m");
    cc::Build::new()
        .file("src/host.m")
        .flag("-fobjc-arc")
        .compile("host");
    for framework in ["IOKit", "Foundation", "CoreFoundation"] {
        println!("cargo:rustc-link-lib=framework={framework}");
    }
    tauri_build::build();
}
