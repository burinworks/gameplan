use crate::{engine, windows};
use tauri::image::Image;
use tauri::menu::{IsMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Wry};

pub const TRAY: &str = "gameplan";

pub fn set_visible(app: &AppHandle, on: bool) -> tauri::Result<()> {
    let present = app.tray_by_id(TRAY).is_some();
    if on && !present {
        build(app)?;
    } else if !on && present {
        app.remove_tray_by_id(TRAY);
    }
    Ok(())
}

fn build(app: &AppHandle) -> tauri::Result<()> {
    let info = crate::about::info(app);
    let open = MenuItem::with_id(app, "open", format!("Open {}", info.name), true, None::<&str>)?;
    let version = MenuItem::with_id(app, "version", format!("Version {}", info.full_version), false, None::<&str>)?;
    let updates = MenuItem::with_id(app, crate::menu::UPDATES_ID, "Check for Updates…", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let mut items: Vec<&dyn IsMenuItem<Wry>> = vec![&open, &sep, &version];
    if info.updates {
        items.push(&updates);
    }
    items.push(&sep);
    items.push(&quit);
    let menu = Menu::with_items(app, &items)?;
    TrayIconBuilder::with_id(TRAY)
        .icon_templated(Image::from_bytes(include_bytes!("../icons/tray-template@2x.png"))?)
        .tooltip(&info.name)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id.as_ref() {
            "open" => show_main(app),
            "quit" => app.exit(0),
            id => crate::menu::on_event(app, id),
        })
        .on_tray_icon_event(|tray, e| {
            tauri_plugin_positioner::on_tray_event(tray.app_handle(), &e);
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                windows::toggle_popover(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

fn show_main(app: &AppHandle) {
    let port = app.state::<engine::Engine>().port();
    windows::show_main(app, port, None);
}

