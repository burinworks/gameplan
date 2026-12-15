use tauri::menu::{IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Manager, Wry};

pub const SETTINGS_ID: &str = "gp-settings";
pub const SETTINGS_PATH: &str = "/settings";
pub const ABOUT_ID: &str = "gp-about";
pub const ABOUT_PATH: &str = "/settings/about";
pub const UPDATES_ID: &str = "gp-updates";
pub const UPDATES_PATH: &str = "/settings/general";
pub const INTRO_ID: &str = "gp-intro";

pub fn build(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let name = app.package_info().name.clone();
    let settings = MenuItem::with_id(app, SETTINGS_ID, "Settings…", true, Some("CmdOrCtrl+,"))?;
    let about = MenuItem::with_id(app, ABOUT_ID, format!("About {name}"), true, None::<&str>)?;
    let updates = MenuItem::with_id(app, UPDATES_ID, "Check for Updates…", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let mut head: Vec<&dyn IsMenuItem<Wry>> = vec![&about];
    if crate::updater::available(app) {
        head.push(&updates);
    }
    head.push(&sep);
    let app_menu = Submenu::with_items(
        app,
        &name,
        true,
        &[
            &head[..],
            &[
            &settings,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::services(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, None)?,
            &PredefinedMenuItem::hide_others(app, None)?,
            &PredefinedMenuItem::show_all(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, None)?,
            ],
        ]
        .concat(),
    )?;
    let edit = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        "Window",
        true,
        &[&PredefinedMenuItem::minimize(app, None)?, &PredefinedMenuItem::fullscreen(app, None)?, &PredefinedMenuItem::close_window(app, None)?],
    )?;
    let intro = MenuItem::with_id(app, INTRO_ID, "Show Intro", true, None::<&str>)?;
    let help = Submenu::with_items(app, "Help", true, &[&intro])?;
    Menu::with_items(app, &[&app_menu, &edit, &window, &help])
}

pub fn target(id: &str) -> Option<&'static str> {
    match id {
        SETTINGS_ID => Some(SETTINGS_PATH),
        ABOUT_ID => Some(ABOUT_PATH),
        UPDATES_ID => Some(UPDATES_PATH),
        _ => None,
    }
}

pub fn on_event(app: &AppHandle, id: &str) {
    let port = app.state::<crate::engine::Engine>().port();
    if id == INTRO_ID {
        crate::windows::show_intro(app, port);
        return;
    }
    let Some(path) = target(id) else { return };
    crate::windows::show_main(app, port, Some(path));
    if id == UPDATES_ID {
        crate::updater::check_for_updates(app.clone(), false);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn menu_items_open_their_settings_page() {
        assert_eq!(target(ABOUT_ID), Some("/settings/about"));
        assert_eq!(target(UPDATES_ID), Some("/settings/general"));
        assert_eq!(target(SETTINGS_ID), Some("/settings"));
        assert_eq!(target("other"), None);
    }
}
