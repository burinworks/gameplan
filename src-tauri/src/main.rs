#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use gameplan_lib::{commands, engine, windows};
use tauri::{Manager, RunEvent};
use tauri_plugin_autostart::MacosLauncher;

/// Passed by the login item: start in the menu bar without showing the window.
const AT_LOGIN: &str = "--at-login";

fn main() {
    let at_login = std::env::args().any(|a| a == AT_LOGIN);
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let port = app.state::<engine::Engine>().port();
            windows::show_main(app, port, None);
        }))
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_positioner::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![AT_LOGIN])))
        .manage(engine::Engine::default())
        .invoke_handler(tauri::generate_handler![
            commands::open_main,
            commands::set_login_item,
            commands::set_menu_bar_icon,
            commands::hide_popover,
            commands::fit_popover,
            commands::quit
        ])
        .setup(move |app| {
            let handle = app.handle().clone();
            match engine::start(&handle) {
                Ok(e) => {
                    if let Err(err) = windows::create_popover(&handle, e.port) {
                        eprintln!("gameplan: menu bar popover: {err}");
                    }
                    commands::reconcile(&handle, e.port);
                    // Started at login → stay in the menu bar; also show the window if there's no menu bar icon to reach it by.
                    let has_tray = handle.tray_by_id(gameplan_lib::tray::TRAY).is_some();
                    if !at_login || !has_tray {
                        windows::show_main(&handle, e.port, None);
                    } else {
                        #[cfg(target_os = "macos")]
                        let _ = handle.set_activation_policy(tauri::ActivationPolicy::Accessory);
                    }
                }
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
