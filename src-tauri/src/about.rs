use crate::{channel, engine, updater};
use std::path::{Path, PathBuf};
use tauri::AppHandle;
use tauri_plugin_autostart::ManagerExt;

pub fn info(app: &AppHandle) -> channel::BuildInfo {
    channel::build_info(
        channel::current(),
        &app.package_info().version.to_string(),
        option_env!("GAMEPLAN_BUILD"),
        option_env!("GAMEPLAN_COMMIT"),
        option_env!("GAMEPLAN_PR"),
        updater::available(app),
    )
}

#[tauri::command]
pub fn build_info(app: AppHandle) -> channel::BuildInfo {
    info(&app)
}

pub fn bundle_of(exe: &Path) -> Option<PathBuf> {
    let bundle = exe.parent()?.parent()?.parent()?;
    (bundle.extension()? == "app").then(|| bundle.to_path_buf())
}

#[tauri::command]
pub fn uninstall(app: AppHandle, delete_data: bool) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let bundle = bundle_of(&exe).ok_or("Gameplan isn't running from an app bundle, so there's nothing to move to the Trash.")?;
    let _ = app.autolaunch().disable();
    engine::stop(&app);
    let _ = std::process::Command::new("tccutil").args(["reset", "All", &app.config().identifier]).status();
    if delete_data {
        for dir in [channel::data_dir(), channel::log_dir()] {
            if dir.exists() {
                std::fs::remove_dir_all(&dir).map_err(|e| format!("could not delete {}: {e}", dir.display()))?;
            }
        }
    }
    trash(&bundle)?;
    app.exit(0);
    Ok(())
}

#[cfg(target_os = "macos")]
fn trash(path: &Path) -> Result<(), String> {
    use objc2_foundation::{NSFileManager, NSString, NSURL};
    let url = NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()));
    NSFileManager::defaultManager().trashItemAtURL_resultingItemURL_error(&url, None).map_err(|e| e.localizedDescription().to_string())
}

#[cfg(not(target_os = "macos"))]
fn trash(_path: &Path) -> Result<(), String> {
    Err("not supported".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_bundle_is_three_levels_above_the_binary() {
        assert_eq!(bundle_of(Path::new("/Applications/Gameplan Dev.app/Contents/MacOS/gameplan-dev")), Some(PathBuf::from("/Applications/Gameplan Dev.app")));
    }

    #[test]
    fn a_bare_binary_has_no_bundle() {
        assert_eq!(bundle_of(Path::new("/repo/src-tauri/target/debug/gameplan")), None);
    }
}
