use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeInfo {
    pub port: u16,
    pub pid: u32,
    pub version: String,
    pub started_at: String,
}

const READY: &str = "GAMEPLAN_READY ";
const READY_TIMEOUT: Duration = Duration::from_secs(15);
const STDERR_TAIL: usize = 20;
const FAILURE_WINDOW: Duration = Duration::from_secs(120);
const LAUNCHD_LABEL: &str = "dev.gameplan.server";

pub fn parse_ready(line: &str) -> Option<RuntimeInfo> {
    serde_json::from_str(line.trim_end().strip_prefix(READY)?).ok()
}

pub fn next_backoff(failures: u32) -> Option<Duration> {
    if failures >= 5 {
        return None;
    }
    let secs = 1u64 << failures.saturating_sub(1).min(5);
    Some(Duration::from_secs(secs.min(30)))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Phase {
    #[default]
    Idle,
    Starting {
        pid: u32,
    },
    Running {
        pid: u32,
    },
    Backoff {
        attempt: u64,
    },
    Stopping,
    Dead,
}

impl Phase {
    pub fn name(self) -> &'static str {
        match self {
            Phase::Idle => "idle",
            Phase::Starting { .. } => "starting",
            Phase::Running { .. } => "running",
            Phase::Backoff { .. } => "backoff",
            Phase::Stopping => "stopping",
            Phase::Dead => "dead",
        }
    }

    pub fn may_become(self, next: Phase) -> bool {
        match (self, next) {
            (Phase::Idle | Phase::Backoff { .. }, Phase::Starting { .. }) => true,
            (Phase::Starting { pid }, Phase::Running { pid: up }) => pid == up,
            (Phase::Starting { .. } | Phase::Running { .. }, Phase::Backoff { .. } | Phase::Dead) => true,
            (Phase::Stopping, Phase::Idle) => true,
            (_, Phase::Stopping) => true,
            _ => false,
        }
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum AfterExit {
    Retry(Duration),
    GiveUp,
}

pub fn after_exit(supervised: bool, failures: u32) -> AfterExit {
    match next_backoff(failures) {
        Some(wait) if !supervised => AfterExit::Retry(wait),
        _ => AfterExit::GiveUp,
    }
}

pub fn reload_after_ready(supervised: bool, moved: bool, stale: bool) -> bool {
    !supervised && (moved || stale)
}

pub fn keeps_stopping(stderr_tail: &str) -> String {
    let reason: Vec<&str> = stderr_tail
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && l.chars().any(char::is_alphanumeric))
        .take_while(|l| !l.starts_with("-----") && !l.starts_with("at "))
        .take(3)
        .collect();
    let mut m = String::from("Gameplan's engine keeps stopping.");
    if !reason.is_empty() {
        let mut r = reason.join(" ").trim_start_matches('#').trim().to_string();
        if r.chars().count() > 200 {
            r = r.chars().take(200).collect::<String>() + "…";
        }
        m.push_str(&format!("\n\n{r}"));
    }
    m.push_str("\n\nThe full log is in ~/Library/Logs/Gameplan/engine.log.");
    m
}

pub fn conflict_message(other: &RuntimeInfo, launchd: bool) -> String {
    let mut m = format!(
        "Another Gameplan engine is already running (version {}, port {}, process {}). Quit it, then open Gameplan again.",
        other.version, other.port, other.pid
    );
    if launchd {
        m.push_str(" It's the old launchd agent: run scripts/install-launchd.sh --uninstall.");
    }
    m
}

pub fn refused_port(stderr_tail: &str) -> Option<u16> {
    let rest = stderr_tail.split("cannot listen on 127.0.0.1:").nth(1)?;
    let digits: String = rest.chars().take_while(char::is_ascii_digit).collect();
    digits.parse().ok()
}

pub fn port_error(stderr_tail: &str, fallback: u16) -> Option<String> {
    stderr_tail.contains("the port is already in use").then(|| {
        let port = refused_port(stderr_tail).unwrap_or(fallback);
        let mut m = format!("Gameplan can't start: port {port} is in use by another app. Quit the app using it, then open Gameplan again.");
        if port != 4747 {
            m.push_str(
                " To go back to the default port, start Gameplan once with GAMEPLAN_PORT=4747 and change the port in Settings › Agents & MCP.",
            );
        }
        m
    })
}

use crate::{channel, windows};
use std::collections::VecDeque;
use std::fs::OpenOptions;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::sync::{mpsc, Mutex};
use std::time::Instant;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

#[derive(Debug, Clone, Copy)]
pub struct EngineHandle {
    pub port: u16,
    pub pid: u32,
}

#[derive(Default)]
pub struct Engine {
    inner: Mutex<State>,
}

#[derive(Default)]
struct State {
    phase: Phase,
    child: Option<CommandChild>,
    port: u16,
    attempts: u64,
    failures: VecDeque<Instant>,
    stale: bool,
}

impl State {
    fn go(&mut self, next: Phase) -> bool {
        if !self.phase.may_become(next) {
            append_log(&format!("[shell] engine: refused {} → {}", self.phase.name(), next.name()));
            return false;
        }
        if self.phase.name() != next.name() {
            append_log(&format!("[shell] engine: {} → {}", self.phase.name(), next.name()));
        }
        self.phase = next;
        true
    }
}

impl Engine {
    pub fn port(&self) -> u16 {
        self.inner.lock().unwrap().port
    }

    pub fn phase(&self) -> Phase {
        self.inner.lock().unwrap().phase
    }

    pub fn window_opened(&self) {
        let mut st = self.inner.lock().unwrap();
        if !matches!(st.phase, Phase::Running { .. }) {
            st.stale = true;
        }
    }
}

fn db_path() -> PathBuf {
    std::env::var("GAMEPLAN_DB").map(PathBuf::from).unwrap_or_else(|_| channel::data_dir().join("gameplan.db"))
}

fn runtime_file() -> PathBuf {
    db_path().with_file_name("engine.json")
}

fn log_file() -> PathBuf {
    channel::log_dir().join("engine.log")
}

fn append_log(line: &str) {
    let path = log_file();
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(f, "{line}");
    }
}

fn pid_alive(pid: u32) -> bool {
    std::process::Command::new("kill")
        .args(["-0", &pid.to_string()])
        .stderr(std::process::Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

fn get(port: u16, path: &str, timeout: Duration) -> Option<String> {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let mut s = TcpStream::connect_timeout(&addr, timeout).ok()?;
    s.set_read_timeout(Some(timeout)).ok()?;
    s.set_write_timeout(Some(timeout)).ok()?;
    write!(s, "GET {path} HTTP/1.0\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n").ok()?;
    let mut buf = String::new();
    s.read_to_string(&mut buf).ok()?;
    let (head, body) = buf.split_once("\r\n\r\n")?;
    head.split_whitespace().nth(1).filter(|c| *c == "200")?;
    Some(body.to_string())
}

pub fn get_json(port: u16, path: &str) -> Option<String> {
    get(port, path, Duration::from_secs(2))
}

fn engine_info(port: u16, timeout: Duration) -> Option<RuntimeInfo> {
    let v: serde_json::Value = serde_json::from_str(&get(port, "/api/info", timeout)?).ok()?;
    Some(RuntimeInfo {
        port: v.get("port")?.as_u64()? as u16,
        pid: v.get("pid").and_then(|p| p.as_u64()).unwrap_or(0) as u32,
        version: v.get("version").and_then(|x| x.as_str()).unwrap_or("unknown").into(),
        started_at: String::new(),
    })
}

fn launchd_agent_loaded() -> bool {
    let uid = std::process::Command::new("id").arg("-u").output().ok();
    let Some(uid) = uid.map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string()) else { return false };
    std::process::Command::new("launchctl")
        .args(["print", &format!("gui/{uid}/{LAUNCHD_LABEL}")])
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

fn find_conflict() -> Option<String> {
    if let Some(other) = std::fs::read_to_string(runtime_file())
        .ok()
        .and_then(|s| serde_json::from_str::<RuntimeInfo>(&s).ok())
    {
        if pid_alive(other.pid) {
            if let Some(live) = engine_info(other.port, Duration::from_millis(500)) {
                if live.pid == other.pid {
                    return Some(conflict_message(&other, false));
                }
            }
        }
    }
    if channel::current().is_release() && launchd_agent_loaded() {
        let other = engine_info(4747, Duration::from_millis(500)).unwrap_or(RuntimeInfo {
            port: 4747,
            pid: 0,
            version: "unknown".into(),
            started_at: String::new(),
        });
        let msg = conflict_message(&other, true);
        return Some(if other.pid == 0 { msg.replace("process 0)", "process unknown)") } else { msg });
    }
    None
}

pub fn fatal(app: &AppHandle, message: &str) {
    append_log(&format!("[shell] fatal: {message}"));
    let handle = app.clone();
    app.dialog()
        .message(message)
        .title("Gameplan")
        .kind(MessageDialogKind::Error)
        .show(move |_| handle.exit(1));
}

enum Ready {
    Up(RuntimeInfo),
    Failed(String),
}

fn spawn(app: &AppHandle, from: Phase, ready: Option<mpsc::Sender<Ready>>) -> Result<(), String> {
    let ui = app.path().resource_dir().map_err(|e| e.to_string())?.join("ui");
    let mut cmd = app.shell().sidecar("gameplan-engine").map_err(|e| e.to_string())?.env("GAMEPLAN_UI", ui).env("GAMEPLAN_STDIN_LIFELINE", "1");
    cmd = cmd.env("GAMEPLAN_DATA_DIR", channel::data_dir()).env("GAMEPLAN_DEFAULT_PORT", channel::current().default_port().to_string());
    for key in ["GAMEPLAN_DB", "GAMEPLAN_PORT"] {
        if let Ok(v) = std::env::var(key) {
            cmd = cmd.env(key, v);
        }
    }
    let (mut rx, child) = cmd.spawn().map_err(|e| format!("could not start the engine: {e}"))?;
    let pid = child.pid();
    append_log(&format!("[shell] engine started, process {pid}"));
    {
        let engine = app.state::<Engine>();
        let mut st = engine.inner.lock().unwrap();
        if st.phase != from || !st.go(Phase::Starting { pid }) {
            drop(st);
            let _ = child.kill();
            return Ok(());
        }
        st.child = Some(child);
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut tail: VecDeque<String> = VecDeque::new();
        let mut ready = ready;
        let mut up = false;
        let supervised = ready.is_some();
        while let Some(ev) = rx.recv().await {
            match ev {
                CommandEvent::Stdout(b) => {
                    let line = String::from_utf8_lossy(&b).trim_end().to_string();
                    append_log(&line);
                    if !up {
                        if let Some(info) = parse_ready(&line) {
                            up = true;
                            on_ready(&app, pid, &info, supervised);
                            if let Some(tx) = ready.take() {
                                let _ = tx.send(Ready::Up(info));
                            }
                        }
                    }
                }
                CommandEvent::Stderr(b) => {
                    let line = String::from_utf8_lossy(&b).trim_end().to_string();
                    append_log(&line);
                    tail.push_back(line);
                    if tail.len() > STDERR_TAIL {
                        tail.pop_front();
                    }
                }
                CommandEvent::Terminated(t) => {
                    append_log(&format!("[shell] engine process {pid} stopped (code {:?}, signal {:?})", t.code, t.signal));
                    break;
                }
                _ => {}
            }
        }
        on_exit(&app, pid, tail.into_iter().collect::<Vec<_>>().join("\n"), ready);
    });
    Ok(())
}

fn on_ready(app: &AppHandle, pid: u32, info: &RuntimeInfo, supervised: bool) {
    let engine = app.state::<Engine>();
    let mut st = engine.inner.lock().unwrap();
    if st.phase == (Phase::Starting { pid }) {
        st.go(Phase::Running { pid });
    }
    let moved = st.port != 0 && st.port != info.port;
    let reload = reload_after_ready(supervised, moved, st.stale);
    st.port = info.port;
    st.stale = false;
    drop(st);
    if reload {
        windows::retarget(app, info.port);
    }
    if !supervised {
        crate::commands::resync(app, info.port);
    }
}

fn exit_is_current(current: Option<u32>, pid: u32) -> bool {
    current == Some(pid)
}

fn on_exit(app: &AppHandle, pid: u32, tail: String, ready: Option<mpsc::Sender<Ready>>) {
    let engine = app.state::<Engine>();
    let mut st = engine.inner.lock().unwrap();
    if !exit_is_current(st.child.as_ref().map(|c| c.pid()), pid) {
        return;
    }
    st.child = None;
    if st.phase == Phase::Stopping {
        return;
    }
    let port = if st.port != 0 { st.port } else { requested_port() };
    let fail = |msg: String| match &ready {
        Some(tx) => {
            if let Err(mpsc::SendError(Ready::Failed(msg))) = tx.send(Ready::Failed(msg)) {
                fatal(app, &msg);
            }
        }
        None => fatal(app, &msg),
    };
    if let Some(msg) = port_error(&tail, port) {
        st.go(Phase::Dead);
        drop(st);
        return fail(msg);
    }
    let now = Instant::now();
    st.failures.push_back(now);
    while st.failures.front().is_some_and(|t| now.duration_since(*t) > FAILURE_WINDOW) {
        st.failures.pop_front();
    }
    let count = st.failures.len() as u32;
    match after_exit(ready.is_some(), count) {
        AfterExit::Retry(wait) => {
            st.attempts += 1;
            let waiting = Phase::Backoff { attempt: st.attempts };
            st.go(waiting);
            drop(st);
            let app = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(wait);
                if app.state::<Engine>().phase() != waiting {
                    return;
                }
                if let Err(e) = spawn(&app, waiting, None) {
                    fatal(&app, &e);
                }
            });
        }
        AfterExit::GiveUp => {
            st.go(Phase::Dead);
            drop(st);
            fail(keeps_stopping(&tail));
        }
    }
}

fn requested_port() -> u16 {
    std::env::var("GAMEPLAN_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(channel::current().default_port())
}

pub fn start(app: &AppHandle) -> Result<EngineHandle, String> {
    if let Some(msg) = find_conflict() {
        return Err(msg);
    }
    let (tx, rx) = mpsc::channel();
    spawn(app, Phase::Idle, Some(tx))?;
    match rx.recv_timeout(READY_TIMEOUT) {
        Ok(Ready::Up(info)) => Ok(EngineHandle { port: info.port, pid: info.pid }),
        Ok(Ready::Failed(msg)) => Err(msg),
        Err(_) => {
            stop(app);
            Err(format!("Gameplan's engine didn't start within 15 seconds. See ~/Library/Logs/{}/engine.log.", channel::current().app_name()))
        }
    }
}

pub fn stop(app: &AppHandle) {
    let engine = app.state::<Engine>();
    let child = {
        let mut st = engine.inner.lock().unwrap();
        st.go(Phase::Stopping);
        st.child.take()
    };
    let Some(child) = child else { return };
    let pid = child.pid();
    let _ = std::process::Command::new("kill").args(["-TERM", &pid.to_string()]).status();
    let deadline = Instant::now() + Duration::from_secs(5);
    while pid_alive(pid) && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(50));
    }
    if pid_alive(pid) {
        let _ = child.kill();
    }
    append_log(&format!("[shell] engine process {pid} stopped by the app"));
}

pub fn restart(app: &AppHandle) -> Result<u16, String> {
    stop(app);
    app.state::<Engine>().inner.lock().unwrap().go(Phase::Idle);
    let (tx, rx) = mpsc::channel();
    spawn(app, Phase::Idle, Some(tx))?;
    match rx.recv_timeout(READY_TIMEOUT) {
        Ok(Ready::Up(info)) => {
            windows::retarget(app, info.port);
            Ok(info.port)
        }
        Ok(Ready::Failed(msg)) => Err(msg),
        Err(_) => Err("Gameplan's engine didn't restart within 15 seconds.".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_window_opened_while_the_engine_was_down_is_reloaded_when_it_is_back() {
        assert!(reload_after_ready(false, false, true));
        assert!(reload_after_ready(false, true, false));
        assert!(!reload_after_ready(false, false, false));
        assert!(!reload_after_ready(true, true, true));
    }

    #[test]
    fn only_the_current_child_exit_counts() {
        assert!(exit_is_current(Some(7), 7));
        assert!(!exit_is_current(None, 7));
        assert!(!exit_is_current(Some(8), 7));
    }

    #[test]
    fn phases_only_move_along_the_lifecycle() {
        let starting = Phase::Starting { pid: 7 };
        let running = Phase::Running { pid: 7 };
        let waiting = Phase::Backoff { attempt: 1 };
        assert!(Phase::Idle.may_become(starting));
        assert!(starting.may_become(running));
        assert!(!starting.may_become(Phase::Running { pid: 8 }));
        assert!(running.may_become(waiting));
        assert!(waiting.may_become(starting));
        assert!(running.may_become(Phase::Dead));
        assert!(!Phase::Dead.may_become(starting));
        assert!(!Phase::Stopping.may_become(starting));
        assert!(Phase::Stopping.may_become(Phase::Idle));
        assert!(!running.may_become(Phase::Idle));
        for p in [Phase::Idle, starting, running, waiting, Phase::Dead, Phase::Stopping] {
            assert!(p.may_become(Phase::Stopping));
        }
    }

    #[test]
    fn a_newer_backoff_or_a_restart_stands_an_old_wait_down() {
        assert_ne!(Phase::Backoff { attempt: 1 }, Phase::Backoff { attempt: 2 });
        assert_ne!(Phase::Backoff { attempt: 1 }, Phase::Idle);
    }

    #[test]
    fn an_exit_is_retried_only_when_nobody_waits_for_it() {
        assert_eq!(after_exit(false, 1), AfterExit::Retry(Duration::from_secs(1)));
        assert_eq!(after_exit(false, 4), AfterExit::Retry(Duration::from_secs(8)));
        assert_eq!(after_exit(false, 5), AfterExit::GiveUp);
        assert_eq!(after_exit(true, 1), AfterExit::GiveUp);
    }

    fn info(version: &str, port: u16, pid: u32) -> RuntimeInfo {
        RuntimeInfo { port, pid, version: version.into(), started_at: "t".into() }
    }

    #[test]
    fn ready_line_parses() {
        let r = parse_ready(r#"GAMEPLAN_READY {"port":4747,"pid":9,"version":"0.1.0","startedAt":"t"}"#).unwrap();
        assert_eq!(r.port, 4747);
        assert_eq!(r.pid, 9);
    }
    #[test]
    fn other_lines_ignored() {
        assert!(parse_ready("gameplan listening on http://127.0.0.1:4747").is_none());
    }
    #[test]
    fn backoff_grows_then_caps() {
        assert_eq!(next_backoff(1), Some(Duration::from_secs(1)));
        assert_eq!(next_backoff(4), Some(Duration::from_secs(8)));
    }
    #[test]
    fn backoff_gives_up_after_five() {
        assert_eq!(next_backoff(5), None);
    }
    #[test]
    fn port_in_use_maps_to_dialog() {
        let m = port_error("gameplan cannot listen on 127.0.0.1:4747: the port is already in use.", 4747).unwrap();
        assert!(m.contains("port 4747 is in use"));
        assert!(!m.contains("Settings"), "Settings can't be reached while the app can't start: {m}");
    }
    #[test]
    fn port_in_use_on_a_custom_port_says_how_to_go_back_to_4747() {
        let m = port_error("the port is already in use", 3000).unwrap();
        assert!(m.contains("port 3000 is in use") && m.contains("GAMEPLAN_PORT=4747"));
    }
    #[test]
    fn conflict_names_version_port_pid() {
        let m = conflict_message(&info("0.0.9", 4747, 42), false);
        assert!(m.contains("0.0.9") && m.contains("4747") && m.contains("42"));
        assert!(!m.contains("launchd"));
    }
    #[test]
    fn conflict_mentions_launchd_uninstall_when_agent_loaded() {
        assert!(conflict_message(&info("0.1.0", 4747, 42), true).contains("install-launchd.sh --uninstall"));
    }
    #[test]
    fn keeps_stopping_shows_the_reason_not_the_stack() {
        let tail = "#\n# Fatal process out of memory: Failed to reserve virtual memory for CodeRange\n#\n----- Native stack trace -----\n 1: 0x104 node::Foo [/x/gameplan-engine]";
        let m = keeps_stopping(tail);
        assert!(m.contains("Fatal process out of memory"));
        assert!(!m.contains("node::Foo"));
        assert!(m.contains("engine.log"));
    }
    #[test]
    fn the_dialog_names_the_port_the_engine_tried_not_the_default() {
        let tail = "gameplan cannot listen on 127.0.0.1:5123: the port is already in use. Pick another";
        assert_eq!(refused_port(tail), Some(5123));
        let m = port_error(tail, 4747).unwrap();
        assert!(m.contains("port 5123 is in use"), "{m}");
        assert!(m.contains("GAMEPLAN_PORT=4747"), "{m}");
        assert_eq!(refused_port("the port is already in use"), None);
    }
    #[test]
    fn other_errors_are_not_port_errors() {
        assert!(port_error("SyntaxError", 4747).is_none());
    }
}
