//! The menu bar icon. Shown only while the `menu_bar_icon` setting is on.

use crate::{engine, windows};
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

pub const TRAY: &str = "gameplan";

/// Adds or removes the menu bar icon.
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
    let open = MenuItem::with_id(app, "open", "Open Gameplan", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    TrayIconBuilder::with_id(TRAY)
        .icon_templated(Image::from_bytes(include_bytes!("../icons/tray-template@2x.png"))?)
        .tooltip("Gameplan")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id.as_ref() {
            "open" => show_main(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                on_left_click(tray.app_handle(), &e);
            }
        })
        .build(app)?;
    Ok(())
}

fn show_main(app: &AppHandle) {
    let port = app.state::<engine::Engine>().port();
    windows::show_main(app, port, None);
}

/// Left click: the popover (Task 6). Until it exists, opens the main window.
fn on_left_click(app: &AppHandle, _e: &TrayIconEvent) {
    show_main(app);
}
