//! Commands the UI calls through ui/src/shell/native.ts.

use crate::{engine, tray, windows};
use tauri::{AppHandle, Manager};
use tauri_plugin_autostart::ManagerExt;

#[tauri::command]
pub fn open_main(app: AppHandle, path: Option<String>) {
    let port = app.state::<engine::Engine>().port();
    windows::show_main(&app, port, path.as_deref());
    windows::hide_popover(&app);
}

#[tauri::command]
pub fn set_login_item(app: AppHandle, on: bool) -> Result<(), String> {
    apply_login_item(&app, on)
}

#[tauri::command]
pub fn set_menu_bar_icon(app: AppHandle, on: bool) -> Result<(), String> {
    tray::set_visible(&app, on).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn hide_popover(app: AppHandle) {
    windows::hide_popover(&app);
}

#[tauri::command]
pub fn fit_popover(app: AppHandle, height: f64) {
    windows::fit_popover(&app, height);
}

#[tauri::command]
pub fn quit(app: AppHandle) {
    app.exit(0);
}

pub fn apply_login_item(app: &AppHandle, on: bool) -> Result<(), String> {
    // A debug build must not register itself to launch at login unless a check asks for it.
    if cfg!(debug_assertions) && std::env::var("GAMEPLAN_LOGIN_ITEM").is_err() {
        return Ok(());
    }
    let launch = app.autolaunch();
    let now = launch.is_enabled().unwrap_or(false);
    let res = match (on, now) {
        (true, false) => launch.enable(),
        (false, true) => launch.disable(),
        _ => Ok(()),
    };
    res.map_err(|e| e.to_string())
}

/// What the engine's settings say about the shell. Missing values keep the defaults (both on).
#[derive(Debug, PartialEq)]
pub struct ShellSettings {
    pub open_at_login: bool,
    pub menu_bar_icon: bool,
}

pub fn parse_shell_settings(json: &str) -> ShellSettings {
    let v: serde_json::Value = serde_json::from_str(json).unwrap_or_default();
    let flag = |k: &str| v.get(k).and_then(|x| x.as_bool()).unwrap_or(true);
    ShellSettings { open_at_login: flag("open_at_login"), menu_bar_icon: flag("menu_bar_icon") }
}

/// What to apply at launch: nothing if the engine didn't answer (never turn back on what the user turned off).
pub fn reconcile_plan(settings_body: Option<&str>) -> Option<ShellSettings> {
    settings_body.map(parse_shell_settings)
}

/// On launch: apply open_at_login and menu_bar_icon as saved, so a change made from a browser tab takes effect.
/// If the settings can't be read, the menu bar icon still appears so the app stays reachable; the login item is left as is.
pub fn reconcile(app: &AppHandle, port: u16) {
    let Some(s) = reconcile_plan(engine::get_json(port, "/api/settings").as_deref()) else {
        let _ = tray::set_visible(app, true);
        return;
    };
    if let Err(e) = apply_login_item(app, s.open_at_login) {
        eprintln!("gameplan: login item: {e}");
    }
    if let Err(e) = tray::set_visible(app, s.menu_bar_icon) {
        eprintln!("gameplan: menu bar icon: {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_flags_read_from_the_engine() {
        let s = parse_shell_settings(r#"{"open_at_login":false,"menu_bar_icon":true,"port":4747}"#);
        assert_eq!(s, ShellSettings { open_at_login: false, menu_bar_icon: true });
    }
    #[test]
    fn no_answer_from_the_engine_changes_nothing() {
        assert_eq!(reconcile_plan(None), None);
        assert_eq!(reconcile_plan(Some(r#"{"open_at_login":false}"#)), Some(ShellSettings { open_at_login: false, menu_bar_icon: true }));
    }
    #[test]
    fn missing_or_broken_settings_keep_both_on() {
        assert_eq!(parse_shell_settings("{}"), ShellSettings { open_at_login: true, menu_bar_icon: true });
        assert_eq!(parse_shell_settings("nope"), ShellSettings { open_at_login: true, menu_bar_icon: true });
    }
}
