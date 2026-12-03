#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use gameplan_lib::windows;
use tauri::{Manager, RunEvent};

fn port() -> u16 {
    std::env::var("GAMEPLAN_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(4747)
}

fn main() {
    let app = tauri::Builder::default()
        .setup(|app| {
            windows::show_main(app.handle(), port(), None);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Gameplan");
    app.run(|handle, event| {
        if let RunEvent::Reopen { .. } = event {
            windows::show_main(handle, port(), None);
        }
        let _ = handle.get_webview_window(windows::MAIN);
    });
}
