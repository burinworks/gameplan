use std::collections::HashMap;
use tauri::{AppHandle, Emitter};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::windows;

pub const CAPTURE: &str = "capture";
pub const TAKEN: &str = "taken";

pub fn parse(accelerator: &str) -> Result<Shortcut, String> {
    accelerator.replace("Cmd", "Super").parse::<Shortcut>().map_err(|e| e.to_string())
}

pub fn apply(app: &AppHandle, capture: Option<&str>) -> HashMap<String, String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let mut errors = HashMap::new();
    let Some(a) = capture else { return errors };
    let shortcut = match parse(a) {
        Ok(s) => s,
        Err(e) => {
            errors.insert(CAPTURE.to_string(), e);
            return errors;
        }
    };
    let res = gs.on_shortcut(shortcut, |app, _s, e| {
        if e.state() != ShortcutState::Pressed {
            return;
        }
        if windows::main_is_focused(app) {
            let _ = app.emit_to(windows::MAIN, "gp://capture", ());
        } else {
            windows::show_popover(app);
            let _ = app.emit_to(windows::MENUBAR, "gp://capture", ());
        }
    });
    if res.is_err() {
        errors.insert(CAPTURE.to_string(), TAKEN.to_string());
    }
    errors
}

#[tauri::command]
pub fn set_hotkeys(app: AppHandle, capture: Option<String>) -> HashMap<String, String> {
    apply(&app, capture.as_deref())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_accelerators_parse() {
        assert!(parse("Alt+Shift+Space").is_ok());
        assert!(parse("Cmd+Alt+G").is_ok());
        assert!(parse("Ctrl+F5").is_ok());
        assert!(parse("Alt+Up").is_ok());
        assert!(parse("Cmd+Nope").is_err());
    }
}
