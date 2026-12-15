#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use gameplan_lib::{about, channel, commands, dock, engine, hotkeys, menu, notices, updater, windows};
use tauri::{Manager, RunEvent};
use tauri_plugin_autostart::MacosLauncher;

const AT_LOGIN: &str = "--at-login";

fn main() {
    let at_login = std::env::args().any(|a| a == AT_LOGIN);
    let context = tauri::generate_context!();
    let updates = updater::usable(channel::current(), context.config().plugins.0.contains_key("updater"));
    let mut builder = tauri::Builder::default();
    if updates {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }
    let app = builder
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if windows::focus_intro(app) {
                return;
            }
            let port = app.state::<engine::Engine>().port();
            windows::show_main(app, port, None);
        }))
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_positioner::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![AT_LOGIN])))
        .manage(engine::Engine::default())
        .manage(updater::Updates::default())
        .invoke_handler(tauri::generate_handler![
            commands::open_main,
            commands::show_intro,
            commands::finish_intro,
            commands::set_login_item,
            commands::set_menu_bar_icon,
            commands::hide_popover,
            commands::fit_popover,
            commands::quit,
            commands::set_dock_badge,
            commands::pick_folder,
            commands::reveal_path,
            commands::restart_engine,
            dock::set_app_icon,
            windows::set_window_opacity,
            windows::open_url,
            hotkeys::set_hotkeys,
            notices::notify,
            notices::notify_permission,
            about::build_info,
            about::uninstall,
            updater::update_state,
            updater::check_for_updates,
            updater::restart_to_update
        ])
        .menu(menu::build)
        .on_menu_event(|app, e| menu::on_event(app, e.id().as_ref()))
        .setup(move |app| {
            let handle = app.handle().clone();
            match engine::start(&handle) {
                Ok(e) => {
                    if let Err(err) = windows::create_popover(&handle, e.port) {
                        eprintln!("gameplan: menu bar popover: {err}");
                    }
                    let mirrored = commands::reconcile(&handle, e.port);
                    if mirrored.is_none() {
                        commands::resync(&handle, e.port);
                    }
                    let start_hidden = mirrored.map_or(true, |s| s.start_hidden);
                    let has_tray = handle.tray_by_id(gameplan_lib::tray::TRAY).is_some();
                    let show_intro = windows::parse_onboarding(engine::get_json(e.port, "/api/onboarding").as_deref());
                    match windows::first_window(at_login, start_hidden, has_tray, show_intro) {
                        windows::FirstWindow::Intro => windows::show_intro(&handle, e.port),
                        windows::FirstWindow::Main => windows::show_main(&handle, e.port, None),
                        windows::FirstWindow::None => windows::sync_presence(&handle),
                    }
                }
                Err(msg) => engine::fatal(&handle, &msg),
            }
            commands::set_dock_badge(handle.clone(), None);
            updater::start(&handle);
            Ok(())
        })
        .build(context)
        .expect("error while building Gameplan");
    app.run(|handle, event| match event {
        RunEvent::Reopen { .. } => {
            let port = handle.state::<engine::Engine>().port();
            if windows::focus_intro(handle) {
                return;
            }
            if port != 0 {
                windows::show_main(handle, port, notices::take_reopen_path().as_deref());
            }
        }
        RunEvent::Exit => engine::stop(handle),
        _ => {}
    });
}
