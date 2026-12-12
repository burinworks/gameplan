use tauri::AppHandle;

pub fn is_png(bytes: &[u8]) -> bool {
    bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A])
}

#[tauri::command]
pub fn set_app_icon(app: AppHandle, png: Option<Vec<u8>>) -> Result<(), String> {
    if let Some(b) = &png {
        if !is_png(b) {
            return Err("not a PNG".into());
        }
    }
    app.run_on_main_thread(move || apply(png)).map_err(|e| e.to_string())
}

#[cfg(target_os = "macos")]
fn apply(png: Option<Vec<u8>>) {
    use objc2::AllocAnyThread;
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSApplication, NSImage};
    use objc2_foundation::NSData;
    let Some(mtm) = MainThreadMarker::new() else { return };
    let app = NSApplication::sharedApplication(mtm);
    let image = png.and_then(|b| NSImage::initWithData(NSImage::alloc(), &NSData::with_bytes(&b)));
    unsafe { app.setApplicationIconImage(image.as_deref()) };
}

#[cfg(not(target_os = "macos"))]
fn apply(_png: Option<Vec<u8>>) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_png_bytes_are_accepted() {
        assert!(is_png(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0]));
        assert!(!is_png(b"<svg/>"));
        assert!(!is_png(&[]));
    }
}
