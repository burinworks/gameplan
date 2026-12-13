fn main() {
    for key in ["GAMEPLAN_CHANNEL", "GAMEPLAN_BUILD", "GAMEPLAN_COMMIT", "GAMEPLAN_PR"] {
        println!("cargo:rerun-if-env-changed={key}");
    }
    tauri_build::build()
}
