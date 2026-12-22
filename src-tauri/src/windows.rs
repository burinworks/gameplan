use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub const MAIN: &str = "main";
pub const MENUBAR: &str = "menubar";
pub const INTRO: &str = "intro";

pub const INIT_SCRIPT: &str = "document.documentElement.dataset.shell = 'tauri';";

pub fn engine_url(port: u16) -> String {
    format!("http://127.0.0.1:{port}/")
}

pub fn main_url(port: u16, path: Option<&str>) -> String {
    format!("{}{}", engine_url(port), path.unwrap_or("").trim_start_matches('/'))
}

pub fn opens_outside(url: &str) -> bool {
    ["http://", "https://", "mailto:"].iter().any(|p| url.starts_with(p))
}

#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    if !opens_outside(&url) {
        return Err("only http, https and mailto links open outside".into());
    }
    std::process::Command::new("open").arg(&url).spawn().map(|_| ()).map_err(|e| e.to_string())
}

const OPENS_DIRECTLY: [&str; 20] = [
    "png", "jpg", "jpeg", "gif", "webp", "heic", "tiff", "bmp", "pdf", "txt", "md", "csv", "json", "log", "mp4", "mov", "mp3", "wav", "m4a", "rtf",
];

pub fn file_path_of(url: &str, home: Option<&str>) -> Option<String> {
    if let Some(rest) = url.strip_prefix("~/") {
        return home.map(|h| format!("{}/{}", h.trim_end_matches('/'), rest));
    }
    if url.starts_with("file://") {
        return url.parse::<tauri::Url>().ok()?.to_file_path().ok()?.to_str().map(String::from);
    }
    url.starts_with('/').then(|| url.to_string())
}

pub fn opens_directly(path: &str) -> bool {
    std::path::Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| OPENS_DIRECTLY.contains(&e.to_ascii_lowercase().as_str()))
}

#[tauri::command]
pub fn open_file(url: String) -> Result<String, String> {
    let path = file_path_of(&url, std::env::var("HOME").ok().as_deref()).ok_or("not a file path")?;
    let at = std::path::Path::new(&path);
    if !at.exists() {
        return Err("missing".into());
    }
    let direct = at.is_file() && opens_directly(&path);
    let mut cmd = std::process::Command::new("open");
    if !direct {
        cmd.arg("-R");
    }
    cmd.arg(&path).spawn().map_err(|e| e.to_string())?;
    Ok(if direct { "opened" } else { "revealed" }.into())
}

fn open_outside(url: &tauri::Url) {
    if opens_outside(url.as_str()) {
        let _ = std::process::Command::new("open").arg(url.as_str()).status();
    }
}

fn parse_url(s: &str) -> tauri::Url {
    s.parse().expect("engine url is valid")
}

fn create_main(app: &AppHandle, port: u16, path: Option<&str>, fullscreen: bool) -> tauri::Result<WebviewWindow> {
    use tauri::window::{Effect, EffectState, EffectsBuilder};
    let builder = WebviewWindowBuilder::new(app, MAIN, WebviewUrl::External(parse_url(&main_url(port, path))))
        .on_new_window(|url, _| {
            open_outside(&url);
            tauri::webview::NewWindowResponse::Deny
        })
        .title("Gameplan")
        .inner_size(1440.0, 900.0)
        .min_inner_size(1080.0, 680.0)
        .center()
        .fullscreen(fullscreen)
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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Presence {
    Window,
    MenuBar,
    DockOnly,
}

pub fn presence(main_visible: bool, has_tray: bool) -> Presence {
    match (main_visible, has_tray) {
        (true, _) => Presence::Window,
        (false, true) => Presence::MenuBar,
        (false, false) => Presence::DockOnly,
    }
}

pub fn sync_presence(app: &AppHandle) {
    let visible = app.get_webview_window(MAIN).is_some_and(|w| w.is_visible().unwrap_or(false));
    set_presence(app, visible);
}

fn set_presence(app: &AppHandle, main_visible: bool) {
    let now = presence(main_visible, app.tray_by_id(crate::tray::TRAY).is_some());
    #[cfg(target_os = "macos")]
    let _ = app.set_activation_policy(match now {
        Presence::MenuBar => tauri::ActivationPolicy::Accessory,
        Presence::Window | Presence::DockOnly => tauri::ActivationPolicy::Regular,
    });
    #[cfg(not(target_os = "macos"))]
    let _ = now;
}

pub fn show_main(app: &AppHandle, port: u16, path: Option<&str>) {
    if port == 0 {
        return;
    }
    #[cfg(target_os = "macos")]
    let _ = app.set_activation_policy(tauri::ActivationPolicy::Regular);
    let (win, fresh) = match app.get_webview_window(MAIN) {
        Some(w) => (w, false),
        None => match create_main(app, port, path, false) {
            Ok(w) => {
                app.state::<crate::engine::Engine>().window_opened();
                (w, true)
            }
            Err(e) => {
                eprintln!("gameplan: could not open the main window: {e}");
                sync_presence(app);
                return;
            }
        },
    };
    let _ = win.unminimize();
    let _ = win.show();
    let _ = win.set_focus();
    crate::hotkeys::retry_taken(app);
    if let (Some(p), false) = (path, fresh) {
        let _ = win.emit_to(MAIN, "gp://navigate", p.to_string());
    }
}

pub fn hide_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(MAIN) {
        let _ = w.hide();
    }
    set_presence(app, false);
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FirstWindow {
    Intro,
    Main,
    None,
}

pub fn first_window(at_login: bool, start_hidden: bool, has_tray: bool, show_intro: bool) -> FirstWindow {
    match (at_login, show_intro) {
        (true, _) if start_hidden && has_tray => FirstWindow::None,
        (true, _) => FirstWindow::Main,
        (false, true) => FirstWindow::Intro,
        (false, false) => FirstWindow::Main,
    }
}

pub fn parse_onboarding(body: Option<&str>) -> bool {
    body.and_then(|b| serde_json::from_str::<serde_json::Value>(b).ok())
        .and_then(|v| v.get("showIntro").and_then(|x| x.as_bool()))
        .unwrap_or(false)
}

static INTRO_UP: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

pub fn intro_url(port: u16) -> String {
    main_url(port, Some(INTRO))
}

pub fn show_intro(app: &AppHandle, port: u16) {
    if port == 0 {
        return;
    }
    #[cfg(target_os = "macos")]
    let _ = app.set_activation_policy(tauri::ActivationPolicy::Regular);
    let win = match app.get_webview_window(MAIN) {
        Some(w) => {
            let _ = w.navigate(parse_url(&intro_url(port)));
            w
        }
        None => match create_main(app, port, Some(INTRO), true) {
            Ok(w) => {
                app.state::<crate::engine::Engine>().window_opened();
                w
            }
            Err(e) => {
                eprintln!("gameplan: could not open the intro: {e}");
                sync_presence(app);
                return;
            }
        },
    };
    INTRO_UP.store(true, std::sync::atomic::Ordering::SeqCst);
    let _ = win.unminimize();
    let _ = win.show();
    let _ = win.set_fullscreen(true);
    let _ = win.set_focus();
}

pub fn finish_intro(app: &AppHandle, port: u16, path: &str) {
    let was_up = INTRO_UP.swap(false, std::sync::atomic::Ordering::SeqCst);
    match app.get_webview_window(MAIN) {
        Some(w) => {
            let _ = w.navigate(parse_url(&main_url(port, Some(path))));
            if was_up || w.is_fullscreen().unwrap_or(false) {
                let _ = w.set_fullscreen(false);
            }
            let _ = w.show();
            let _ = w.set_focus();
        }
        None => show_main(app, port, Some(path)),
    }
    sync_presence(app);
}

pub const POPOVER_W: f64 = 320.0;
const POPOVER_H: f64 = 360.0;

static LAST_BLUR_HIDE: std::sync::Mutex<Option<std::time::Instant>> = std::sync::Mutex::new(None);

pub fn create_popover(app: &AppHandle, port: u16) -> tauri::Result<()> {
    use tauri::window::{Effect, EffectState, EffectsBuilder};
    if app.get_webview_window(MENUBAR).is_some() {
        return Ok(());
    }
    let url = parse_url(&format!("{}{MENUBAR}", engine_url(port)));
    let win = WebviewWindowBuilder::new(app, MENUBAR, WebviewUrl::External(url))
        .title("Gameplan")
        .inner_size(POPOVER_W, POPOVER_H)
        .decorations(false)
        .transparent(true)
        .resizable(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .visible(false)
        .shadow(true)
        .effects(EffectsBuilder::new().effect(Effect::Menu).state(EffectState::Active).radius(16.0).build())
        .initialization_script(INIT_SCRIPT)
        .on_new_window(|url, _| {
            open_outside(&url);
            tauri::webview::NewWindowResponse::Deny
        })
        .build()?;
    let handle = app.clone();
    win.on_window_event(move |e| {
        if let tauri::WindowEvent::Focused(false) = e {
            *LAST_BLUR_HIDE.lock().unwrap() = Some(std::time::Instant::now());
            hide_popover(&handle);
        }
    });
    Ok(())
}

pub fn toggle_popover(app: &AppHandle) {
    let Some(w) = app.get_webview_window(MENUBAR) else { return };
    if w.is_visible().unwrap_or(false) {
        let _ = w.hide();
        return;
    }
    let just_hid = LAST_BLUR_HIDE.lock().unwrap().is_some_and(|t| t.elapsed() < std::time::Duration::from_millis(400));
    if just_hid {
        return;
    }
    place_popover(app, &w);
    let _ = w.show();
    let _ = w.set_focus();
}

pub fn show_popover(app: &AppHandle) {
    let Some(w) = app.get_webview_window(MENUBAR) else { return };
    place_popover(app, &w);
    let _ = w.show();
    let _ = w.set_focus();
}

pub fn hide_popover(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(MENUBAR) {
        let _ = w.hide();
    }
}

pub fn fit_popover(app: &AppHandle, height: f64) {
    if let Some(w) = app.get_webview_window(MENUBAR) {
        let h = height.clamp(120.0, 640.0);
        let _ = w.set_size(tauri::LogicalSize::new(POPOVER_W, h));
    }
}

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
    fn the_app_keeps_its_dock_icon_whenever_the_menu_bar_icon_is_off() {
        assert_eq!(presence(true, true), Presence::Window);
        assert_eq!(presence(true, false), Presence::Window);
        assert_eq!(presence(false, true), Presence::MenuBar);
        assert_eq!(presence(false, false), Presence::DockOnly);
    }

    #[test]
    fn a_new_main_window_opens_straight_at_the_path() {
        assert_eq!(main_url(4747, None), "http://127.0.0.1:4747/");
        assert_eq!(main_url(4747, Some("/p/site/timeline?task=t1")), "http://127.0.0.1:4747/p/site/timeline?task=t1");
        assert_eq!(main_url(4747, Some("/settings")), "http://127.0.0.1:4747/settings");
    }
    #[test]
    fn only_web_and_mail_links_leave_the_app() {
        assert!(opens_outside("https://github.com/o/r/pull/1"));
        assert!(opens_outside("http://example.com"));
        assert!(opens_outside("mailto:a@b.c"));
        assert!(!opens_outside("file:///etc/passwd"));
        assert!(!opens_outside("javascript:alert(1)"));
        assert!(!opens_outside("x-apple.systempreferences:"));
    }
    #[test]
    fn only_the_main_window_may_start_dragging() {
        let caps: serde_json::Value = serde_json::from_str(include_str!("../capabilities/main-drag.json")).unwrap();
        let perms = caps["permissions"].as_array().unwrap();
        assert!(perms.iter().any(|p| p == "core:window:allow-start-dragging"));
        assert_eq!(caps["windows"], serde_json::json!(["main"]));
        let shared: serde_json::Value = serde_json::from_str(include_str!("../capabilities/default.json")).unwrap();
        assert!(!shared["permissions"].as_array().unwrap().iter().any(|p| p == "core:window:allow-start-dragging"));
    }
    #[test]
    fn the_intro_is_the_first_window_only_on_a_first_launch_by_hand() {
        assert_eq!(first_window(false, true, true, true), FirstWindow::Intro);
        assert_eq!(first_window(true, true, true, true), FirstWindow::None);
        assert_eq!(first_window(true, true, false, true), FirstWindow::Main);
        assert_eq!(first_window(true, false, true, true), FirstWindow::Main);
        assert_eq!(first_window(false, true, true, false), FirstWindow::Main);
    }
    #[test]
    fn a_bad_onboarding_answer_never_shows_the_intro() {
        assert!(parse_onboarding(Some(r#"{"showIntro":true}"#)));
        assert!(!parse_onboarding(Some(r#"{"showIntro":false}"#)));
        assert!(!parse_onboarding(None));
        assert!(!parse_onboarding(Some("nope")));
        assert!(!parse_onboarding(Some("{}")));
    }
    #[test]
    fn the_intro_opens_in_the_main_window() {
        assert_eq!(intro_url(4747), "http://127.0.0.1:4747/intro");
    }
    #[test]
    fn engine_url_is_loopback_with_port() {
        assert_eq!(engine_url(4747), "http://127.0.0.1:4747/");
    }
}

pub fn window_theme(appearance: Option<&str>) -> Option<tauri::Theme> {
    match appearance {
        Some("dark") => Some(tauri::Theme::Dark),
        Some("light") => Some(tauri::Theme::Light),
        _ => None,
    }
}

pub fn effect_alpha(opacity: f64) -> f64 {
    if opacity.is_finite() {
        opacity.clamp(0.3, 1.0)
    } else {
        1.0
    }
}

#[tauri::command]
pub fn set_window_opacity(app: AppHandle, opacity: f64, appearance: Option<String>) -> Result<(), String> {
    let alpha = effect_alpha(opacity);
    app.set_theme(window_theme(appearance.as_deref()));
    let Some(w) = app.get_webview_window(MAIN) else { return Ok(()) };
    #[cfg(target_os = "macos")]
    {
        let ns = w.ns_window().map_err(|e| e.to_string())? as usize;
        app.run_on_main_thread(move || unsafe { fade_effect_views(ns as *mut objc2::runtime::AnyObject, alpha, 3) })
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (w, alpha);
    Ok(())
}

#[cfg(target_os = "macos")]
unsafe fn fade_effect_views(ns_window: *mut objc2::runtime::AnyObject, alpha: f64, depth: u8) {
    use objc2::msg_send;
    use objc2::runtime::AnyObject;
    if ns_window.is_null() {
        return;
    }
    let content: *mut AnyObject = msg_send![ns_window, contentView];
    fade_in_view(content, alpha, depth);
}

#[cfg(target_os = "macos")]
unsafe fn fade_in_view(view: *mut objc2::runtime::AnyObject, alpha: f64, depth: u8) {
    use objc2::msg_send;
    use objc2::runtime::{AnyClass, AnyObject, Bool};
    let Some(effect) = AnyClass::get(c"NSVisualEffectView") else { return };
    if view.is_null() {
        return;
    }
    let is_effect: Bool = msg_send![view, isKindOfClass: effect];
    if is_effect.as_bool() {
        let _: () = msg_send![view, setAlphaValue: alpha];
        return;
    }
    if depth == 0 {
        return;
    }
    let subviews: *mut AnyObject = msg_send![view, subviews];
    let n: usize = msg_send![subviews, count];
    for i in 0..n {
        let v: *mut AnyObject = msg_send![subviews, objectAtIndex: i];
        fade_in_view(v, alpha, depth - 1);
    }
}

#[cfg(test)]
mod opacity_tests {
    use super::{effect_alpha, file_path_of, opens_directly, window_theme};

    #[test]
    fn attached_files_resolve_to_absolute_paths() {
        assert_eq!(file_path_of("/a b/shot.png", None).as_deref(), Some("/a b/shot.png"));
        assert_eq!(file_path_of("~/Desktop/shot.png", Some("/Users/me")).as_deref(), Some("/Users/me/Desktop/shot.png"));
        assert_eq!(file_path_of("~/x", None), None);
        assert_eq!(file_path_of("file:///a%20b/shot.png", None).as_deref(), Some("/a b/shot.png"));
        assert_eq!(file_path_of("https://example.com/a.png", None), None);
        assert_eq!(file_path_of("notes.md", None), None);
    }

    #[test]
    fn only_documents_and_media_open_directly() {
        assert!(opens_directly("/a/shot.PNG"));
        assert!(opens_directly("/a/report.pdf"));
        assert!(!opens_directly("/a/run.command"));
        assert!(!opens_directly("/a/Tool.app"));
        assert!(!opens_directly("/a/page.html"));
        assert!(!opens_directly("/a/folder"));
    }

    #[test]
    fn window_theme_follows_the_app_appearance() {
        assert_eq!(window_theme(Some("dark")), Some(tauri::Theme::Dark));
        assert_eq!(window_theme(Some("light")), Some(tauri::Theme::Light));
        assert_eq!(window_theme(Some("system")), None);
        assert_eq!(window_theme(None), None);
    }

    #[test]
    fn effect_alpha_stays_between_30_and_100_percent() {
        assert_eq!(effect_alpha(0.1), 0.3);
        assert_eq!(effect_alpha(0.55), 0.55);
        assert_eq!(effect_alpha(1.4), 1.0);
        assert_eq!(effect_alpha(f64::NAN), 1.0);
    }
}

pub type Frame = (f64, f64, f64, f64);

pub fn popover_origin(tray: Option<Frame>, win_w: f64, screen: Frame, scale: f64) -> (f64, f64) {
    let (sx, sy, sw, sh) = screen;
    let gap = 6.0 * scale;
    match tray {
        Some((x, y, w, h)) => {
            let left = x + w / 2.0 - win_w / 2.0;
            let max = (sx + sw - win_w - gap).max(sx + gap);
            (left.clamp(sx + gap, max), y + h + gap)
        }
        None => (sx + (sw - win_w) / 2.0, sy + sh * 0.22),
    }
}

fn tray_frame(app: &AppHandle) -> Option<Frame> {
    let rect = app.tray_by_id(crate::tray::TRAY)?.rect().ok().flatten()?;
    let scale = app.primary_monitor().ok().flatten().map(|m| m.scale_factor()).unwrap_or(1.0);
    let p = rect.position.to_physical::<f64>(scale);
    let s = rect.size.to_physical::<f64>(scale);
    if s.width <= 0.0 || s.height <= 0.0 {
        return None;
    }
    Some((p.x, p.y, s.width, s.height))
}

pub fn place_popover(app: &AppHandle, w: &WebviewWindow) {
    let tray = tray_frame(app);
    let monitor = match tray {
        Some((x, y, _, _)) => app.monitor_from_point(x, y).ok().flatten(),
        None => app
            .cursor_position()
            .ok()
            .and_then(|c| app.monitor_from_point(c.x, c.y).ok().flatten()),
    }
    .or_else(|| app.primary_monitor().ok().flatten());
    let Some(m) = monitor else { return };
    let scale = m.scale_factor();
    let screen = (m.position().x as f64, m.position().y as f64, m.size().width as f64, m.size().height as f64);
    let win_w = w.outer_size().map(|s| s.width as f64).unwrap_or(POPOVER_W * scale);
    let (x, y) = popover_origin(tray, win_w, screen, scale);
    let _ = w.set_position(tauri::PhysicalPosition::new(x.round() as i32, y.round() as i32));
}

pub fn main_is_focused(app: &AppHandle) -> bool {
    app.get_webview_window(MAIN).is_some_and(|w| w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false))
}

#[cfg(test)]
mod popover_tests {
    use super::popover_origin;

    #[test]
    fn the_popover_sits_centred_under_the_tray_icon() {
        let screen = (0.0, 0.0, 3024.0, 1964.0);
        assert_eq!(popover_origin(Some((2000.0, 0.0, 44.0, 48.0)), 640.0, screen, 2.0), (1702.0, 60.0));
    }

    #[test]
    fn it_stays_on_screen_near_the_right_edge() {
        let screen = (0.0, 0.0, 3024.0, 1964.0);
        assert_eq!(popover_origin(Some((2990.0, 0.0, 30.0, 48.0)), 640.0, screen, 2.0).0, 3024.0 - 640.0 - 12.0);
    }

    #[test]
    fn with_no_tray_icon_it_opens_centred_near_the_top() {
        let screen = (100.0, 0.0, 2000.0, 1000.0);
        assert_eq!(popover_origin(None, 600.0, screen, 2.0), (800.0, 220.0));
    }
}
