use std::{
    collections::hash_map::DefaultHasher,
    fs::{self, Metadata, OpenOptions},
    hash::{Hash, Hasher},
    io::{self, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
};

static FILE_ACCESS: Mutex<()> = Mutex::new(());
static TEMP_ID: AtomicU64 = AtomicU64::new(0);
const CHANGED_FILE: &str = "This canvas was changed outside the directory panel.";

fn directory() -> io::Result<PathBuf> {
    let executable = std::env::current_exe()?;
    let parent = executable
        .parent()
        .ok_or_else(|| io::Error::other("Cannot locate the Excalidraw folder."))?;
    let path = parent.join("目录");
    match fs::create_dir(&path) {
        Ok(()) => {}
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {}
        Err(error) => return Err(error),
    }
    let metadata = fs::symlink_metadata(&path)?;
    if !metadata.is_dir() || linked(&metadata) {
        return Err(io::Error::other("The canvas directory must be a local folder."));
    }
    Ok(path)
}

fn linked(metadata: &Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
    }
    #[cfg(not(windows))]
    {
        metadata.file_type().is_symlink()
    }
}

fn valid_name(name: &str) -> bool {
    !name.starts_with('.')
        && !name.chars().any(|c| matches!(c, '/' | '\\' | ':') || c.is_control())
        && Path::new(name)
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("excalidraw"))
}

fn board_path(root: &Path, name: &str) -> io::Result<PathBuf> {
    if !valid_name(name) {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "Invalid canvas name."));
    }
    let path = root.join(name);
    let metadata = fs::symlink_metadata(&path)?;
    if !metadata.is_file() || linked(&metadata) {
        return Err(io::Error::other("The selected canvas must be a regular file."));
    }
    Ok(path)
}

fn revision(contents: &str) -> String {
    let mut hasher = DefaultHasher::new();
    contents.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

fn replace_canvas(path: &Path, expected: &str, contents: &str) -> io::Result<String> {
    if revision(&fs::read_to_string(path)?) != expected {
        return Err(io::Error::other(CHANGED_FILE));
    }
    let temp = path.with_file_name(format!(
        ".excalidraw-save-{}-{}.tmp",
        std::process::id(),
        TEMP_ID.fetch_add(1, Ordering::Relaxed)
    ));
    let mut file = OpenOptions::new().write(true).create_new(true).open(&temp)?;
    let result = (|| {
        file.write_all(contents.as_bytes())?;
        file.sync_all()?;
        drop(file);
        if revision(&fs::read_to_string(path)?) != expected {
            return Err(io::Error::other(CHANGED_FILE));
        }
        fs::rename(&temp, path)?;
        Ok(revision(contents))
    })();
    if result.is_err() {
        let _ = fs::remove_file(temp);
    }
    result
}

#[tauri::command]
pub async fn list_directory_canvases() -> Result<Vec<String>, String> {
    let entries = fs::read_dir(directory().map_err(|error| error.to_string())?)
        .map_err(|error| error.to_string())?;
    let mut names = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|error| error.to_string())?;
        let Ok(name) = entry.file_name().into_string() else {
            continue;
        };
        if valid_name(&name)
            && fs::symlink_metadata(entry.path()).is_ok_and(|m| m.is_file() && !linked(&m))
        {
            names.push(name);
        }
    }
    names.sort();
    Ok(names)
}

#[tauri::command]
pub async fn read_directory_canvas(name: String) -> Result<(String, String), String> {
    let result = (|| -> io::Result<_> {
        let _lock = FILE_ACCESS.lock().unwrap_or_else(|poison| poison.into_inner());
        let path = board_path(&directory()?, &name)?;
        let contents = fs::read_to_string(path)?;
        let version = revision(&contents);
        Ok((contents, version))
    })();
    result.map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn write_directory_canvas(
    name: String,
    expected_revision: String,
    contents: String,
) -> Result<String, String> {
    let result = (|| -> io::Result<_> {
        let _lock = FILE_ACCESS.lock().unwrap_or_else(|poison| poison.into_inner());
        let path = board_path(&directory()?, &name)?;
        replace_canvas(&path, &expected_revision, &contents)
    })();
    result.map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn restricts_names_to_canvas_files() {
        assert!(valid_name("数字电路.excalidraw"));
        assert!(valid_name("CANVAS.EXCALIDRAW"));
        for name in ["../a.excalidraw", "a\\b.excalidraw", "C:a.excalidraw", ".tmp.excalidraw", "a.json"] {
            assert!(!valid_name(name));
        }
    }

    #[test]
    fn refuses_to_overwrite_an_external_edit() -> io::Result<()> {
        let root = std::env::temp_dir().join(format!(
            "excalidraw-directory-test-{}-{}",
            std::process::id(),
            TEMP_ID.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir(&root)?;
        let path = root.join("test.excalidraw");
        fs::write(&path, "old")?;
        let next = replace_canvas(&path, &revision("old"), "new")?;
        assert_eq!(next, revision("new"));
        assert!(replace_canvas(&path, &revision("old"), "stale").is_err());
        assert_eq!(fs::read_to_string(&path)?, "new");
        fs::remove_file(path)?;
        fs::remove_dir(root)?;
        Ok(())
    }
}
