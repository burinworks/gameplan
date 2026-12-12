use std::collections::HashMap;
use tauri::{AppHandle, Emitter};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::windows;

pub const CAPTURE: &str = "capture";
pub const POPOVER: &str = "popover";
pub const TAKEN: &str = "taken";

pub fn parse(accelerator: &str) -> Result<Shortcut, String> {
    accelerator.replace("Cmd", "Super").parse::<Shortcut>().map_err(|e| e.to_string())
}

pub fn plan(capture: Option<&str>, popover: Option<&str>) -> (Vec<(&'static str, Shortcut)>, HashMap<String, String>) {
    let mut out = Vec::new();
    let mut errors = HashMap::new();
    let mut seen: Vec<Shortcut> = Vec::new();
    for (slot, a) in [(CAPTURE, capture), (POPOVER, popover)] {
        let Some(a) = a else { continue };
        match parse(a) {
            Ok(s) if seen.contains(&s) => {
                errors.insert(slot.to_string(), TAKEN.to_string());
            }
            Ok(s) => {
                seen.push(s);
                out.push((slot, s));
            }
            Err(e) => {
                errors.insert(slot.to_string(), e);
            }
        }
    }
    (out, errors)
}

pub fn apply(app: &AppHandle, capture: Option<&str>, popover: Option<&str>) -> HashMap<String, String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let (todo, mut errors) = plan(capture, popover);
    for (slot, shortcut) in todo {
        let res = gs.on_shortcut(shortcut, move |app, _s, e| {
            if e.state() != ShortcutState::Pressed {
                return;
            }
            if slot == CAPTURE && windows::main_is_focused(app) {
                let _ = app.emit_to(windows::MAIN, "gp://capture", ());
            } else if slot == CAPTURE {
                windows::show_popover(app);
                let _ = app.emit_to(windows::MENUBAR, "gp://capture", ());
            } else {
                windows::toggle_popover(app);
            }
        });
        if res.is_err() {
            errors.insert(slot.to_string(), TAKEN.to_string());
        }
    }
    errors
}

#[tauri::command]
pub fn set_hotkeys(app: AppHandle, capture: Option<String>, popover: Option<String>) -> HashMap<String, String> {
    apply(&app, capture.as_deref(), popover.as_deref())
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

    #[test]
    fn plan_skips_empty_slots_and_refuses_a_duplicate() {
        let (todo, errors) = plan(Some("Alt+Shift+Space"), None);
        assert_eq!(todo.len(), 1);
        assert!(errors.is_empty());
        let (todo, errors) = plan(Some("Cmd+Alt+G"), Some("Cmd+Alt+G"));
        assert_eq!(todo.len(), 1);
        assert_eq!(errors.get(POPOVER).map(String::as_str), Some(TAKEN));
        let (todo, errors) = plan(None, Some("Cmd+Bogus"));
        assert!(todo.is_empty());
        assert!(errors.contains_key(POPOVER));
    }
}
