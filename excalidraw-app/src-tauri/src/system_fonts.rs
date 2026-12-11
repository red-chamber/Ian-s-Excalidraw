#[tauri::command]
pub async fn list_system_fonts() -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(installed_font_families)
        .await
        .map_err(|error| error.to_string())?
}

#[cfg(windows)]
fn installed_font_families() -> Result<Vec<String>, String> {
    use std::{collections::BTreeSet, ptr::null_mut};
    use windows_sys::Win32::Graphics::Gdi::{
        CreateCompatibleDC, DeleteDC, EnumFontFamiliesExW, LOGFONTW, TEXTMETRICW,
        DEFAULT_CHARSET,
    };

    unsafe extern "system" fn collect_font(
        font: *const LOGFONTW,
        _: *const TEXTMETRICW,
        _: u32,
        context: isize,
    ) -> i32 {
        // GDI invokes this synchronously; the set and LOGFONTW are live for the call.
        let names = unsafe { &mut *(context as *mut BTreeSet<String>) };
        let name = unsafe { &(*font).lfFaceName };
        let length = name.iter().position(|&unit| unit == 0).unwrap_or(name.len());
        if let Ok(name) = String::from_utf16(&name[..length]) {
            if !name.is_empty() && !name.starts_with('@') {
                names.insert(name);
            }
        }
        1
    }

    let mut names = BTreeSet::<String>::new();
    let query = LOGFONTW {
        lfCharSet: DEFAULT_CHARSET,
        ..LOGFONTW::default()
    };
    unsafe {
        let dc = CreateCompatibleDC(null_mut());
        if dc.is_null() {
            return Err("Could not enumerate Windows fonts".into());
        }
        EnumFontFamiliesExW(
            dc,
            &query,
            Some(collect_font),
            &mut names as *mut BTreeSet<String> as isize,
            0,
        );
        DeleteDC(dc);
    }
    if names.is_empty() {
        return Err("No installed fonts were returned".into());
    }
    Ok(names.into_iter().collect())
}

#[cfg(not(windows))]
fn installed_font_families() -> Result<Vec<String>, String> {
    Err("Native font enumeration is only available on Windows".into())
}

#[cfg(all(test, windows))]
mod tests {
    #[test]
    fn lists_installed_windows_families_without_vertical_aliases() {
        let names = super::installed_font_families().unwrap();
        assert!(!names.is_empty());
        assert!(names.iter().all(|name| !name.starts_with('@')));
    }
}
