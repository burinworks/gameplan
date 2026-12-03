#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use gameplan_lib::{engine, windows};
use tauri::{Manager, RunEvent};

fn main() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let port = app.state::<engine::Engine>().port();
            windows::show_main(app, port, None);
        }))
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(engine::Engine::default())
        .setup(|app| {
            let handle = app.handle().clone();
            match engine::start(&handle) {
                Ok(e) => windows::show_main(&handle, e.port, None),
                Err(msg) => engine::fatal(&handle, &msg),
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Gameplan");
    app.run(|handle, event| match event {
        RunEvent::Reopen { .. } => {
            let port = handle.state::<engine::Engine>().port();
            if port != 0 {
                windows::show_main(handle, port, None);
            }
        }
        RunEvent::Exit => engine::stop(handle),
        _ => {}
    });
}
