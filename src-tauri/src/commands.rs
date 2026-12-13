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
    let res = tray::set_visible(&app, on).map_err(|e| e.to_string());
    windows::sync_presence(&app);
    res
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
pub async fn pick_folder(app: AppHandle) -> Option<String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = tauri::async_runtime::spawn_blocking(move || app.dialog().file().blocking_pick_folder()).await.ok()??;
    picked.into_path().ok().map(|p| p.to_string_lossy().into_owned())
}

pub fn reveal_args(path: &str) -> [&str; 2] {
    ["-R", path]
}

#[tauri::command]
pub fn reveal_path(path: String) -> Result<(), String> {
    if !path.starts_with('/') {
        return Err("not an absolute path".into());
    }
    std::process::Command::new("open").args(reveal_args(&path)).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn restart_engine(app: AppHandle) -> Result<u16, String> {
    tauri::async_runtime::spawn_blocking(move || engine::restart(&app)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn quit(app: AppHandle) {
    app.exit(0);
}

pub fn apply_login_item(app: &AppHandle, on: bool) -> Result<(), String> {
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

#[derive(Debug, PartialEq)]
pub struct ShellSettings {
    pub open_at_login: bool,
    pub menu_bar_icon: bool,
    pub start_hidden: bool,
    pub hotkey_capture: Option<String>,
}

pub fn parse_shell_settings(json: &str) -> ShellSettings {
    let v: serde_json::Value = serde_json::from_str(json).unwrap_or_default();
    let flag = |k: &str| v.get(k).and_then(|x| x.as_bool()).unwrap_or(true);
    let text = |k: &str| v.get(k).and_then(|x| x.as_str()).map(String::from);
    ShellSettings { open_at_login: flag("open_at_login"), menu_bar_icon: flag("menu_bar_icon"), start_hidden: flag("start_hidden"), hotkey_capture: text("hotkey_capture") }
}

pub fn reconcile_plan(settings_body: Option<&str>) -> Option<ShellSettings> {
    settings_body.map(parse_shell_settings)
}

pub fn show_main_at_start(at_login: bool, start_hidden: bool, has_tray: bool) -> bool {
    !(at_login && start_hidden && has_tray)
}

#[tauri::command]
pub fn set_dock_badge(app: AppHandle, count: Option<i64>) {
    let info = crate::about::info(&app);
    let label = crate::channel::dock_badge(info.badge.as_deref(), count);
    if let Some(win) = app.webview_windows().values().next() {
        let _ = win.set_badge_label(label);
    }
}

pub const MIRROR_TRIES: u32 = 5;

pub fn mirror_retry(tries: u32) -> Option<std::time::Duration> {
    (tries < MIRROR_TRIES).then(|| std::time::Duration::from_secs(u64::from(tries.max(1))))
}

fn read_settings(port: u16) -> Option<ShellSettings> {
    reconcile_plan(engine::get_json(port, "/api/settings").as_deref())
}

fn apply_settings(app: &AppHandle, s: &ShellSettings) {
    if let Err(e) = apply_login_item(app, s.open_at_login) {
        eprintln!("gameplan: login item: {e}");
    }
    if let Err(e) = tray::set_visible(app, s.menu_bar_icon) {
        eprintln!("gameplan: menu bar icon: {e}");
    }
    for (slot, err) in crate::hotkeys::apply(app, s.hotkey_capture.as_deref()) {
        eprintln!("gameplan: global shortcut {slot}: {err}");
    }
}

pub fn reconcile(app: &AppHandle, port: u16) -> Option<ShellSettings> {
    let Some(s) = read_settings(port) else {
        let _ = tray::set_visible(app, true);
        return None;
    };
    apply_settings(app, &s);
    Some(s)
}

pub fn resync(app: &AppHandle, port: u16) {
    let app = app.clone();
    std::thread::spawn(move || {
        let mut tries = 0;
        let settings = loop {
            tries += 1;
            if let Some(s) = read_settings(port) {
                break Some(s);
            }
            match mirror_retry(tries) {
                Some(wait) => std::thread::sleep(wait),
                None => break None,
            }
        };
        let Some(s) = settings else {
            eprintln!("gameplan: settings not read after {tries} tries");
            return;
        };
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            apply_settings(&handle, &s);
            windows::sync_presence(&handle);
        });
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_flags_read_from_the_engine() {
        let s = parse_shell_settings(r#"{"open_at_login":false,"menu_bar_icon":true,"port":4747}"#);
        assert_eq!(s, ShellSettings { open_at_login: false, menu_bar_icon: true, start_hidden: true, hotkey_capture: None });
    }
    #[test]
    fn no_answer_from_the_engine_changes_nothing() {
        assert_eq!(reconcile_plan(None), None);
        assert_eq!(reconcile_plan(Some(r#"{"open_at_login":false}"#)), Some(ShellSettings { open_at_login: false, menu_bar_icon: true, start_hidden: true, hotkey_capture: None }));
    }
    #[test]
    fn settings_the_engine_did_not_answer_are_read_again_five_times() {
        assert_eq!(mirror_retry(1), Some(std::time::Duration::from_secs(1)));
        assert_eq!(mirror_retry(4), Some(std::time::Duration::from_secs(4)));
        assert_eq!(mirror_retry(MIRROR_TRIES), None);
    }
    #[test]
    fn hidden_only_for_login_launch_with_tray_and_setting_on() {
        assert!(!show_main_at_start(true, true, true));
        assert!(show_main_at_start(true, false, true));
        assert!(show_main_at_start(false, true, true));
        assert!(show_main_at_start(true, true, false));
    }
    #[test]
    fn reveal_selects_the_file_in_finder() {
        assert_eq!(reveal_args("/a b/gameplan.db"), ["-R", "/a b/gameplan.db"]);
    }
    #[test]
    fn hotkeys_read_as_optional_strings() {
        let s = parse_shell_settings(r#"{"hotkey_capture":"Alt+Shift+Space"}"#);
        assert_eq!(s.hotkey_capture.as_deref(), Some("Alt+Shift+Space"));
    }
    #[test]
    fn start_hidden_defaults_on_when_missing() {
        assert!(parse_shell_settings("{}").start_hidden);
        assert!(!parse_shell_settings(r#"{"start_hidden":false}"#).start_hidden);
    }
    #[test]
    fn missing_or_broken_settings_keep_both_on() {
        assert_eq!(parse_shell_settings("{}"), ShellSettings { open_at_login: true, menu_bar_icon: true, start_hidden: true, hotkey_capture: None });
        assert_eq!(parse_shell_settings("nope"), ShellSettings { open_at_login: true, menu_bar_icon: true, start_hidden: true, hotkey_capture: None });
    }
}
