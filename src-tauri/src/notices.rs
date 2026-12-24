use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::AppHandle;
use tauri_plugin_notification::{NotificationExt, PermissionState};

pub const ALERT_SOUND: &str = "Glass";

pub const CLICK_WINDOW: Duration = Duration::from_secs(5 * 60);

static LAST: Mutex<Option<(String, Instant)>> = Mutex::new(None);

pub fn reopen_path(last: Option<&(String, Instant)>, now: Instant) -> Option<String> {
    let (path, at) = last?;
    (now.saturating_duration_since(*at) <= CLICK_WINDOW).then(|| path.clone())
}

pub fn take_reopen_path() -> Option<String> {
    let mut last = LAST.lock().unwrap();
    let out = reopen_path(last.as_ref(), Instant::now());
    *last = None;
    out
}

pub fn show(app: &AppHandle, title: &str, body: &str, path: &str, sound: bool) -> Result<(), String> {
    let mut n = app.notification().builder().title(title).body(body);
    if sound {
        n = n.sound(ALERT_SOUND);
    }
    n.show().map_err(|e| e.to_string())?;
    *LAST.lock().unwrap() = Some((path.to_string(), Instant::now()));
    Ok(())
}

#[tauri::command]
pub fn notify(app: AppHandle, title: String, body: String, path: String, sound: Option<bool>) -> Result<(), String> {
    show(&app, &title, &body, &path, sound.unwrap_or(false))
}

#[tauri::command]
pub fn notify_permission(app: AppHandle) -> bool {
    let n = app.notification();
    match n.permission_state() {
        Ok(PermissionState::Granted) => true,
        _ => matches!(n.request_permission(), Ok(PermissionState::Granted)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_click_within_five_minutes_opens_the_notice_path() {
        let at = Instant::now();
        let last = ("/p/site/timeline?task=t1".to_string(), at);
        assert_eq!(reopen_path(Some(&last), at + Duration::from_secs(60)).as_deref(), Some("/p/site/timeline?task=t1"));
        assert_eq!(reopen_path(Some(&last), at + Duration::from_secs(301)), None);
        assert_eq!(reopen_path(None, at), None);
    }
}
