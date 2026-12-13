use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::windows;

pub const CAPTURE: &str = "capture";
pub const TAKEN: &str = "taken";

pub fn parse(accelerator: &str) -> Result<Shortcut, String> {
    accelerator.replace("Cmd", "Super").parse::<Shortcut>().map_err(|e| e.to_string())
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub enum Hotkey {
    #[default]
    Off,
    Bound(String),
    Taken(String),
    Invalid(String),
}

impl Hotkey {
    pub fn after(accelerator: Option<&str>, parsed: Result<(), String>, registered: bool) -> Hotkey {
        match (accelerator, parsed) {
            (None, _) => Hotkey::Off,
            (Some(_), Err(e)) => Hotkey::Invalid(e),
            (Some(a), Ok(())) if registered => Hotkey::Bound(a.to_string()),
            (Some(a), Ok(())) => Hotkey::Taken(a.to_string()),
        }
    }

    pub fn error(&self) -> Option<String> {
        match self {
            Hotkey::Off | Hotkey::Bound(_) => None,
            Hotkey::Taken(_) => Some(TAKEN.to_string()),
            Hotkey::Invalid(e) => Some(e.clone()),
        }
    }

    pub fn retry(&self) -> Option<&str> {
        match self {
            Hotkey::Taken(a) => Some(a),
            _ => None,
        }
    }
}

static CURRENT: Mutex<Hotkey> = Mutex::new(Hotkey::Off);

pub fn current() -> Hotkey {
    CURRENT.lock().unwrap().clone()
}

fn on_press(app: &AppHandle) {
    if windows::main_is_focused(app) {
        let _ = app.emit_to(windows::MAIN, "gp://capture", ());
    } else {
        windows::show_popover(app);
        let _ = app.emit_to(windows::MENUBAR, "gp://capture", ());
    }
}

pub fn apply(app: &AppHandle, capture: Option<&str>) -> HashMap<String, String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let parsed = capture.map(parse);
    let registered = match &parsed {
        Some(Ok(shortcut)) => gs
            .on_shortcut(*shortcut, |app, _s, e| {
                if e.state() == ShortcutState::Pressed {
                    on_press(app);
                }
            })
            .is_ok(),
        _ => false,
    };
    let now = Hotkey::after(capture, parsed.map_or(Ok(()), |p| p.map(|_| ())), registered);
    let errors = now.error().map(|e| (CAPTURE.to_string(), e)).into_iter().collect();
    *CURRENT.lock().unwrap() = now;
    errors
}

pub fn retry_taken(app: &AppHandle) {
    let now = current();
    if let Some(accelerator) = now.retry() {
        apply(app, Some(accelerator));
    }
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

    #[test]
    fn a_shortcut_another_app_holds_is_the_only_one_tried_again() {
        let taken = Hotkey::after(Some("Alt+Space"), Ok(()), false);
        assert_eq!(taken, Hotkey::Taken("Alt+Space".into()));
        assert_eq!(taken.retry(), Some("Alt+Space"));
        assert_eq!(taken.error().as_deref(), Some(TAKEN));
        let bound = Hotkey::after(Some("Alt+Space"), Ok(()), true);
        assert_eq!((bound.retry(), bound.error()), (None, None));
        let invalid = Hotkey::after(Some("Cmd+Nope"), Err("bad key".into()), false);
        assert_eq!((invalid.retry(), invalid.error().as_deref()), (None, Some("bad key")));
        assert_eq!(Hotkey::after(None, Ok(()), false), Hotkey::Off);
    }
}
