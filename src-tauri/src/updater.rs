use crate::{channel, engine, menu, notices};
use serde::Serialize;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

pub const FEED_BASE: &str = "https://burinworks.github.io/gameplan";
pub const EVENT: &str = "gp://update";
const FIRST_CHECK: Duration = Duration::from_secs(20);
const EVERY: Duration = Duration::from_secs(8 * 60 * 60);

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum UpdateState {
    Off,
    Idle,
    Checking,
    UpToDate,
    Available { version: String },
    Installing { version: String },
    Ready { version: String },
    Failed { message: String },
}

impl UpdateState {
    pub fn busy(&self) -> bool {
        matches!(self, UpdateState::Checking | UpdateState::Installing { .. })
    }
}

pub struct Updates(Mutex<UpdateState>);

static ANNOUNCED: Mutex<Option<String>> = Mutex::new(None);

pub fn notice(state: &UpdateState) -> Option<(String, String)> {
    match state {
        UpdateState::Available { version } => Some((format!("Gameplan {version} is available"), "Open Settings to install it.".into())),
        UpdateState::Ready { version } => Some((format!("Gameplan {version} is ready"), "Restart Gameplan to use it.".into())),
        _ => None,
    }
}

pub fn fresh(announced: Option<&str>, state: &UpdateState) -> Option<String> {
    match state {
        UpdateState::Available { version } | UpdateState::Ready { version } if announced != Some(version.as_str()) => Some(version.clone()),
        _ => None,
    }
}

fn announce(app: &AppHandle, state: &UpdateState) {
    let mut announced = ANNOUNCED.lock().unwrap();
    let (Some(version), Some((title, body))) = (fresh(announced.as_deref(), state), notice(state)) else {
        return;
    };
    if notices::show(app, &title, &body, menu::UPDATES_PATH, false).is_ok() {
        *announced = Some(version);
    }
}

impl Default for Updates {
    fn default() -> Self {
        Updates(Mutex::new(UpdateState::Idle))
    }
}

pub fn feed_url(beta: bool) -> String {
    format!("{FEED_BASE}/{}.json", if beta { "beta" } else { "stable" })
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct UpdatePrefs {
    pub auto_install: bool,
    pub beta: bool,
}

pub fn parse_prefs(json: Option<&str>) -> UpdatePrefs {
    let v: serde_json::Value = json.and_then(|j| serde_json::from_str(j).ok()).unwrap_or_default();
    let flag = |k: &str, d: bool| v.get(k).and_then(|x| x.as_bool()).unwrap_or(d);
    UpdatePrefs { auto_install: flag("auto_install_updates", true), beta: flag("beta_updates", false) }
}

pub fn usable(channel: channel::Channel, configured: bool) -> bool {
    channel.is_release() && configured
}

pub fn configured(app: &AppHandle) -> bool {
    app.config().plugins.0.get("updater").and_then(|u| u.get("pubkey")).and_then(|k| k.as_str()).is_some_and(|k| !k.is_empty())
}

pub fn available(app: &AppHandle) -> bool {
    usable(channel::current(), configured(app))
}

pub fn state(app: &AppHandle) -> UpdateState {
    if !available(app) {
        return UpdateState::Off;
    }
    app.state::<Updates>().0.lock().unwrap().clone()
}

fn set(app: &AppHandle, next: UpdateState) {
    *app.state::<Updates>().0.lock().unwrap() = next.clone();
    let _ = app.emit(EVENT, next);
}

fn begin(app: &AppHandle) -> bool {
    let updates = app.state::<Updates>();
    let mut st = updates.0.lock().unwrap();
    if st.busy() || matches!(*st, UpdateState::Ready { .. }) {
        return false;
    }
    *st = UpdateState::Checking;
    drop(st);
    let _ = app.emit(EVENT, UpdateState::Checking);
    true
}

fn prefs(app: &AppHandle) -> UpdatePrefs {
    let port = app.state::<engine::Engine>().port();
    parse_prefs(engine::get_json(port, "/api/settings").as_deref())
}

pub async fn run(app: AppHandle, install: bool, tell: bool) {
    if !available(&app) || !begin(&app) {
        return;
    }
    let end = check(&app, install).await;
    set(&app, end.clone());
    if tell {
        announce(&app, &end);
    }
}

async fn check(app: &AppHandle, install: bool) -> UpdateState {
    use tauri_plugin_updater::UpdaterExt;
    let p = prefs(app);
    let found = match app.updater_builder().endpoints(vec![feed_url(p.beta).parse().expect("feed url")]).and_then(|b| b.build()) {
        Ok(u) => u.check().await,
        Err(e) => Err(e),
    };
    let update = match found {
        Ok(Some(u)) => u,
        Ok(None) => return UpdateState::UpToDate,
        Err(e) => return UpdateState::Failed { message: e.to_string() },
    };
    let version = update.version.clone();
    if !(install || p.auto_install) {
        return UpdateState::Available { version };
    }
    set(app, UpdateState::Installing { version: version.clone() });
    match update.download_and_install(|_, _| {}, || {}).await {
        Ok(()) => UpdateState::Ready { version },
        Err(e) => UpdateState::Failed { message: e.to_string() },
    }
}

pub fn start(app: &AppHandle) {
    if !available(app) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(FIRST_CHECK);
        loop {
            tauri::async_runtime::block_on(run(app.clone(), false, true));
            std::thread::sleep(EVERY);
        }
    });
}

pub fn check_on_reopen(app: &AppHandle) {
    tauri::async_runtime::spawn(run(app.clone(), false, true));
}

#[tauri::command]
pub fn update_state(app: AppHandle) -> UpdateState {
    state(&app)
}

#[tauri::command]
pub fn check_for_updates(app: AppHandle, install: bool) {
    if let UpdateState::Failed { .. } | UpdateState::UpToDate | UpdateState::Available { .. } = state(&app) {
        set(&app, UpdateState::Idle);
    }
    tauri::async_runtime::spawn(run(app, install, false));
}

#[tauri::command]
pub fn restart_to_update(app: AppHandle) {
    if let UpdateState::Ready { .. } = state(&app) {
        engine::stop(&app);
        app.restart();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use channel::Channel;

    #[test]
    fn the_beta_switch_picks_the_feed() {
        assert_eq!(feed_url(false), "https://burinworks.github.io/gameplan/stable.json");
        assert_eq!(feed_url(true), "https://burinworks.github.io/gameplan/beta.json");
    }

    #[test]
    fn only_release_builds_with_a_key_update_themselves() {
        assert!(usable(Channel::Stable, true));
        assert!(usable(Channel::Beta, true));
        assert!(!usable(Channel::Stable, false));
        assert!(!usable(Channel::Test, true));
        assert!(!usable(Channel::Local, true));
    }

    #[test]
    fn update_prefs_default_to_auto_install_and_no_beta() {
        assert_eq!(parse_prefs(None), UpdatePrefs { auto_install: true, beta: false });
        assert_eq!(parse_prefs(Some(r#"{"auto_install_updates":false,"beta_updates":true}"#)), UpdatePrefs { auto_install: false, beta: true });
        assert_eq!(parse_prefs(Some("nope")), UpdatePrefs { auto_install: true, beta: false });
    }

    #[test]
    fn checking_and_installing_are_busy() {
        assert!(UpdateState::Checking.busy());
        assert!(UpdateState::Installing { version: "0.5.0".into() }.busy());
        assert!(!UpdateState::UpToDate.busy());
    }

    #[test]
    fn a_found_update_is_announced_once_per_version() {
        let ready = UpdateState::Ready { version: "0.5.0".into() };
        let waiting = UpdateState::Available { version: "0.5.0".into() };
        assert_eq!(notice(&ready), Some(("Gameplan 0.5.0 is ready".into(), "Restart Gameplan to use it.".into())));
        assert_eq!(notice(&waiting), Some(("Gameplan 0.5.0 is available".into(), "Open Settings to install it.".into())));
        assert_eq!(notice(&UpdateState::UpToDate), None);
        assert_eq!(fresh(None, &waiting).as_deref(), Some("0.5.0"));
        assert_eq!(fresh(Some("0.5.0"), &ready), None);
        assert_eq!(fresh(Some("0.4.0"), &ready).as_deref(), Some("0.5.0"));
        assert_eq!(fresh(None, &UpdateState::Failed { message: "offline".into() }), None);
    }

    #[test]
    fn state_reaches_the_ui_tagged() {
        let v = serde_json::to_value(UpdateState::Ready { version: "0.5.0".into() }).unwrap();
        assert_eq!(v, serde_json::json!({ "state": "ready", "version": "0.5.0" }));
        assert_eq!(serde_json::to_value(UpdateState::UpToDate).unwrap(), serde_json::json!({ "state": "upToDate" }));
    }
}
