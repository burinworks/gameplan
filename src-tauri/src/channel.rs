use serde::Serialize;
use std::path::PathBuf;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Channel {
    Local,
    Pr,
    Test,
    Beta,
    Stable,
}

impl Channel {
    pub fn parse(s: Option<&str>) -> Channel {
        match s {
            Some("pr") => Channel::Pr,
            Some("test") => Channel::Test,
            Some("beta") => Channel::Beta,
            Some("stable") => Channel::Stable,
            _ => Channel::Local,
        }
    }

    pub fn app_name(self) -> &'static str {
        match self {
            Channel::Local => "Gameplan Dev",
            Channel::Pr | Channel::Test => "Gameplan Test",
            Channel::Beta | Channel::Stable => "Gameplan",
        }
    }

    pub fn default_port(self) -> u16 {
        match self {
            Channel::Local => 4748,
            Channel::Pr | Channel::Test => 4749,
            Channel::Beta | Channel::Stable => 4747,
        }
    }

    pub fn is_release(self) -> bool {
        matches!(self, Channel::Beta | Channel::Stable)
    }
}

pub fn current() -> Channel {
    Channel::parse(option_env!("GAMEPLAN_CHANNEL"))
}

fn home() -> PathBuf {
    PathBuf::from(std::env::var("HOME").unwrap_or_else(|_| "/".into()))
}

pub fn data_dir() -> PathBuf {
    home().join("Library/Application Support").join(current().app_name())
}

pub fn log_dir() -> PathBuf {
    home().join("Library/Logs").join(current().app_name())
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildInfo {
    pub name: String,
    pub channel: Channel,
    pub version: String,
    pub build: Option<String>,
    pub commit: Option<String>,
    pub pull_request: Option<String>,
    pub tag: Option<String>,
    pub badge: Option<String>,
    pub full_version: String,
    pub updates: bool,
}

fn some(s: Option<&str>) -> Option<String> {
    s.map(str::trim).filter(|s| !s.is_empty()).map(String::from)
}

pub fn build_info(channel: Channel, version: &str, build: Option<&str>, commit: Option<&str>, pr: Option<&str>, updates: bool) -> BuildInfo {
    let build = some(build);
    let commit = some(commit);
    let pr = some(pr);
    let n = build.clone().unwrap_or_else(|| "?".into());
    let short = commit.as_deref().map(|c| c.chars().take(7).collect::<String>());
    let tag = match channel {
        Channel::Local => Some(match &short {
            Some(c) => format!("Local build · {c}"),
            None => "Local build".into(),
        }),
        Channel::Pr => Some(match &pr {
            Some(p) => format!("PR #{p} · build {n}"),
            None => format!("Test · build {n}"),
        }),
        Channel::Test => Some(format!("Test · build {n}")),
        Channel::Beta => Some(format!("Beta · build {n}")),
        Channel::Stable => None,
    };
    let badge = match channel {
        Channel::Local => Some("DEV".into()),
        Channel::Pr | Channel::Test => Some(format!("TEST {n}")),
        _ => None,
    };
    let mut full_version = match &build {
        Some(b) => format!("{version} (build {b})"),
        None => version.to_string(),
    };
    match channel {
        Channel::Beta => full_version.push_str(" · beta"),
        Channel::Pr | Channel::Test => full_version.push_str(" · test"),
        Channel::Local => full_version.push_str(" · dev"),
        Channel::Stable => {}
    }
    if !channel.is_release() {
        if let Some(c) = &short {
            full_version.push_str(&format!(" · {c}"));
        }
    }
    BuildInfo { name: channel.app_name().into(), channel, version: version.into(), build, commit, pull_request: pr, tag, badge, full_version, updates }
}

pub fn dock_badge(channel_badge: Option<&str>, count: Option<i64>) -> Option<String> {
    let count = count.filter(|n| *n > 0).map(|n| n.to_string());
    match (channel_badge, count) {
        (Some(b), Some(c)) => Some(format!("{b} · {c}")),
        (Some(b), None) => Some(b.into()),
        (None, c) => c,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_bare_build_is_local() {
        assert_eq!(Channel::parse(None), Channel::Local);
        assert_eq!(Channel::parse(Some("nonsense")), Channel::Local);
        assert_eq!(Channel::parse(Some("beta")), Channel::Beta);
    }

    #[test]
    fn each_preview_channel_has_its_own_name_and_port() {
        assert_eq!((Channel::Local.app_name(), Channel::Local.default_port()), ("Gameplan Dev", 4748));
        assert_eq!((Channel::Test.app_name(), Channel::Test.default_port()), ("Gameplan Test", 4749));
        assert_eq!(Channel::Pr.app_name(), Channel::Test.app_name());
    }

    #[test]
    fn beta_and_stable_are_the_real_app() {
        for c in [Channel::Beta, Channel::Stable] {
            assert_eq!((c.app_name(), c.default_port(), c.is_release()), ("Gameplan", 4747, true));
        }
        assert!(!Channel::Test.is_release());
    }

    #[test]
    fn stable_shows_a_plain_version_and_no_tag() {
        let b = build_info(Channel::Stable, "0.5.0", Some("214"), Some("a1b2c3d4e5"), None, true);
        assert_eq!(b.full_version, "0.5.0 (build 214)");
        assert_eq!(b.tag, None);
        assert_eq!(b.badge, None);
    }

    #[test]
    fn beta_says_beta_but_not_the_commit() {
        let b = build_info(Channel::Beta, "0.4.6", Some("214"), Some("a1b2c3d4e5"), None, true);
        assert_eq!(b.full_version, "0.4.6 (build 214) · beta");
        assert_eq!(b.tag.as_deref(), Some("Beta · build 214"));
    }

    #[test]
    fn preview_builds_carry_the_short_commit() {
        let t = build_info(Channel::Test, "0.4.6", Some("214"), Some("a1b2c3d4e5"), None, false);
        assert_eq!(t.full_version, "0.4.6 (build 214) · test · a1b2c3d");
        assert_eq!(t.badge.as_deref(), Some("TEST 214"));
        let l = build_info(Channel::Local, "0.1.0", Some("12"), Some("a1b2c3d4e5"), None, false);
        assert_eq!(l.tag.as_deref(), Some("Local build · a1b2c3d"));
        assert_eq!(l.full_version, "0.1.0 (build 12) · dev · a1b2c3d");
    }

    #[test]
    fn pr_builds_name_the_pull_request() {
        let b = build_info(Channel::Pr, "0.4.6", Some("214"), Some("abc"), Some("42"), false);
        assert_eq!(b.tag.as_deref(), Some("PR #42 · build 214"));
    }

    #[test]
    fn a_dev_run_without_build_facts_still_reads_well() {
        let b = build_info(Channel::Local, "0.1.0", None, Some(""), None, false);
        assert_eq!(b.full_version, "0.1.0 · dev");
        assert_eq!(b.tag.as_deref(), Some("Local build"));
    }

    #[test]
    fn preview_dock_badge_keeps_the_count() {
        assert_eq!(dock_badge(Some("DEV"), Some(4)).as_deref(), Some("DEV · 4"));
        assert_eq!(dock_badge(Some("DEV"), Some(0)).as_deref(), Some("DEV"));
        assert_eq!(dock_badge(None, Some(4)).as_deref(), Some("4"));
        assert_eq!(dock_badge(None, None), None);
    }
}
