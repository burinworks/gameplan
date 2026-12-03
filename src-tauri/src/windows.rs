//! The main window (the engine's UI in a vibrant window) and its show/hide behaviour.

use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub const MAIN: &str = "main";
pub const MENUBAR: &str = "menubar";

/// Runs before the page's own scripts, so the UI renders in its Tauri look from the first paint.
pub const INIT_SCRIPT: &str = "document.documentElement.dataset.shell = 'tauri';";

pub fn engine_url(port: u16) -> String {
    format!("http://127.0.0.1:{port}/")
}

fn parse_url(s: &str) -> tauri::Url {
    s.parse().expect("engine url is valid")
}

fn create_main(app: &AppHandle, port: u16) -> tauri::Result<WebviewWindow> {
    use tauri::window::{Effect, EffectState, EffectsBuilder};
    let builder = WebviewWindowBuilder::new(app, MAIN, WebviewUrl::External(parse_url(&engine_url(port))))
        .title("Gameplan")
        .inner_size(1440.0, 900.0)
        .min_inner_size(1080.0, 680.0)
        .center()
        .transparent(true)
        .effects(EffectsBuilder::new().effect(Effect::Sidebar).state(EffectState::FollowsWindowActiveState).build())
        .initialization_script(INIT_SCRIPT);
    #[cfg(target_os = "macos")]
    let builder = builder.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
    let win = builder.build()?;
    let handle = app.clone();
    win.on_window_event(move |e| {
        if let tauri::WindowEvent::CloseRequested { api, .. } = e {
            api.prevent_close();
            hide_main(&handle);
        }
    });
    Ok(win)
}

/// Creates or shows the main window, brings the Dock icon back, focuses it, and optionally sends the UI to `path`.
pub fn show_main(app: &AppHandle, port: u16, path: Option<&str>) {
    #[cfg(target_os = "macos")]
    let _ = app.set_activation_policy(tauri::ActivationPolicy::Regular);
    let win = match app.get_webview_window(MAIN) {
        Some(w) => w,
        None => match create_main(app, port) {
            Ok(w) => w,
            Err(e) => {
                eprintln!("gameplan: could not open the main window: {e}");
                return;
            }
        },
    };
    let _ = win.unminimize();
    let _ = win.show();
    let _ = win.set_focus();
    if let Some(p) = path {
        let _ = win.emit_to(MAIN, "gp://navigate", p.to_string());
    }
}

/// Hides the main window; with no window open Gameplan lives only in the menu bar (no Dock icon).
pub fn hide_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(MAIN) {
        let _ = w.hide();
    }
    #[cfg(target_os = "macos")]
    let _ = app.set_activation_policy(tauri::ActivationPolicy::Accessory);
}

pub fn hide_popover(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(MENUBAR) {
        let _ = w.hide();
    }
}

/// Points every open window at a new engine port (after the engine came back on another port).
pub fn retarget(app: &AppHandle, port: u16) {
    for (label, w) in app.webview_windows() {
        let suffix = if label == MAIN { "" } else { label.as_str() };
        let _ = w.navigate(parse_url(&format!("{}{}", engine_url(port), suffix)));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn engine_url_is_loopback_with_port() {
        assert_eq!(engine_url(4747), "http://127.0.0.1:4747/");
    }
}
