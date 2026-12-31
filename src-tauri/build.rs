fn main() {
    println!("cargo:rerun-if-changed=src/notifications.m");
    println!("cargo:rerun-if-changed=src/folder.m");
    cc::Build::new()
        .file("src/notifications.m")
        .file("src/folder.m")
        .flag("-fobjc-arc")
        .compile("notifications");
    println!("cargo:rustc-link-lib=framework=UserNotifications");
    tauri_build::build()
}
