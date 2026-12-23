use std::{
    collections::hash_map::DefaultHasher,
    fs::{self, File, Metadata, OpenOptions},
    hash::{Hash, Hasher},
    io::{self, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::UNIX_EPOCH,
};

static TEMP_ID: AtomicU64 = AtomicU64::new(0);
const CHANGED_FILE: &str = "This canvas was changed outside the directory panel.";
const RECOVERY: &str = ".excalidraw-recovery";

fn checked_directory(path: &Path) -> io::Result<()> {
    match fs::create_dir(path) {
        Ok(()) => {}
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {}
        Err(error) => return Err(error),
    }
    let metadata = fs::symlink_metadata(path)?;
    if !metadata.is_dir() || linked(&metadata) {
        return Err(io::Error::other("The canvas directory must be a local folder."));
    }
    Ok(())
}

fn directory() -> io::Result<PathBuf> {
    let executable = std::env::current_exe()?;
    let parent = executable
        .parent()
        .ok_or_else(|| io::Error::other("Cannot locate the Excalidraw folder."))?;
    let path = parent.join("目录");
    checked_directory(&path)?;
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

fn checked_file(path: &Path) -> io::Result<()> {
    let metadata = fs::symlink_metadata(path)?;
    if !metadata.is_file() || linked(&metadata) {
        return Err(io::Error::other("The selected canvas must be a regular file."));
    }
    Ok(())
}

fn board_path(root: &Path, name: &str) -> io::Result<PathBuf> {
    if !valid_name(name) {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "Invalid canvas name."));
    }
    let path = root.join(name);
    checked_file(&path)?;
    Ok(path)
}

fn revision(contents: &str) -> String {
    let mut hasher = DefaultHasher::new();
    contents.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

fn lock_writes(root: &Path) -> io::Result<File> {
    // The OS releases the lock if the process exits, including after a crash.
    let path = root.join(RECOVERY);
    checked_directory(&path)?;
    let path = path.join("write.lock");
    match checked_file(&path) {
        Ok(()) => {}
        Err(error) if error.kind() == io::ErrorKind::NotFound => {}
        Err(error) => return Err(error),
    }
    let file = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(path)?;
    file.lock()?;
    Ok(file)
}

fn atomic_write(path: &Path, contents: &str, before_replace: impl FnOnce() -> io::Result<()>) -> io::Result<()> {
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
        before_replace()?;
        fs::rename(&temp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(temp);
    }
    result
}

fn replace_canvas(root: &Path, name: &str, expected: &str, contents: &str) -> io::Result<String> {
    let _lock = lock_writes(root)?;
    let path = board_path(root, name)?;
    let previous = fs::read_to_string(&path)?;
    if revision(&previous) != expected {
        return Err(io::Error::other(CHANGED_FILE));
    }
    if previous == contents {
        return Ok(expected.to_owned());
    }
    let backups = recovery_board_directory(root, "previous", name, true)?
        .ok_or_else(|| io::Error::other("Cannot create the previous-version directory."))?;
    let backup = backups.join(format!("{expected}.excalidraw"));
    atomic_write(&backup, &previous, || Ok(()))?;
    atomic_write(&path, contents, || {
        checked_file(&path)?;
        if revision(&fs::read_to_string(&path)?) != expected {
            return Err(io::Error::other(CHANGED_FILE));
        }
        Ok(())
    })?;
    if let Ok(entries) = fs::read_dir(backups) {
        for entry in entries.flatten() {
            let old_backup = entry.path();
            if old_backup != backup && backup_revision(&old_backup).is_some() {
                let _ = fs::remove_file(old_backup);
            }
        }
    }
    Ok(revision(contents))
}

fn backup_revision(path: &Path) -> Option<&str> {
    let revision = path.file_name()?.to_str()?.strip_suffix(".excalidraw")?;
    (revision.len() == 16 && revision.bytes().all(|byte| byte.is_ascii_hexdigit()))
        .then_some(revision)
}

fn valid_token(token: &str) -> bool {
    !token.is_empty() && token.len() <= 80
        && token.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

fn recovery_board_directory(root: &Path, branch: &str, name: &str, create: bool) -> io::Result<Option<PathBuf>> {
    if !valid_name(name) {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "Invalid canvas name."));
    }
    let root_folder = root.join(RECOVERY);
    let branch = root_folder.join(branch);
    let board = branch.join(name);
    for path in [&root_folder, &branch, &board] {
        if create {
            checked_directory(path)?;
        } else {
            match fs::symlink_metadata(path) {
                Ok(metadata) if metadata.is_dir() && !linked(&metadata) => {}
                Ok(_) => return Err(io::Error::other("Invalid recovery directory.")),
                Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
                Err(error) => return Err(error),
            }
        }
    }
    Ok(Some(board))
}

fn draft_file(folder: &Path, id: &str, base_revision: &str) -> io::Result<PathBuf> {
    if !valid_token(id) || !valid_token(base_revision) {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "Invalid canvas draft identifier."));
    }
    Ok(folder.join(format!("{id}.{base_revision}.excalidraw")))
}

type DraftEntry = (String, String, u64, String);

fn read_drafts(root: &Path, name: &str) -> io::Result<Vec<DraftEntry>> {
    let Some(folder) = recovery_board_directory(root, "drafts", name, false)? else {
        return Ok(Vec::new());
    };
    let mut drafts = Vec::new();
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        let Ok(filename) = entry.file_name().into_string() else { continue };
        let Some((id, base_revision)) = filename
            .strip_suffix(".excalidraw")
            .and_then(|stem| stem.split_once('.'))
        else { continue };
        if !valid_token(id) || !valid_token(base_revision) {
            continue;
        }
        let path = entry.path();
        if checked_file(&path).is_err() {
            continue;
        }
        let updated = entry.metadata().and_then(|metadata| metadata.modified())
            .ok().and_then(|modified| modified.duration_since(UNIX_EPOCH).ok())
            .map_or(0, |duration| duration.as_millis() as u64);
        match fs::read_to_string(&path) {
            Ok(contents) => drafts.push((id.to_owned(), base_revision.to_owned(), updated, contents)),
            // Another session may just have committed this draft.
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => return Err(error),
        }
    }
    drafts.sort_by(|left, right| right.2.cmp(&left.2));
    Ok(drafts)
}

fn store_draft(root: &Path, name: &str, id: &str, base_revision: &str, contents: &str) -> io::Result<()> {
    let _lock = lock_writes(root)?;
    let folder = recovery_board_directory(root, "drafts", name, true)?
        .ok_or_else(|| io::Error::other("Cannot create the recovery directory."))?;
    atomic_write(&draft_file(&folder, id, base_revision)?, contents, || Ok(()))
}

fn discard_draft(root: &Path, name: &str, id: &str, base_revision: &str, expected_contents: &str) -> io::Result<()> {
    let _lock = lock_writes(root)?;
    let Some(folder) = recovery_board_directory(root, "drafts", name, false)? else {
        return Ok(());
    };
    let path = draft_file(&folder, id, base_revision)?;
    match checked_file(&path) {
        Ok(()) => {}
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error),
    }
    // A different process may still own and update this draft.
    if fs::read_to_string(&path)? == expected_contents {
        fs::remove_file(path)?;
    }
    Ok(())
}

fn previous_version(root: &Path, name: &str) -> io::Result<Option<String>> {
    let Some(folder) = recovery_board_directory(root, "previous", name, false)? else {
        return Ok(None);
    };
    let current = match board_path(root, name).and_then(fs::read_to_string) {
        Ok(contents) => Some(revision(&contents)),
        Err(error) if matches!(error.kind(), io::ErrorKind::NotFound | io::ErrorKind::InvalidData) => None,
        Err(error) => return Err(error),
    };
    let mut candidates = Vec::new();
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        let path = entry.path();
        let Some(version) = backup_revision(&path) else { continue };
        if current.as_deref() != Some(version) && checked_file(&path).is_ok() {
            if let Ok(modified) = entry.metadata().and_then(|metadata| metadata.modified()) {
                candidates.push((modified, path));
            }
        }
    }
    candidates.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, path) in candidates {
        match fs::read_to_string(path) {
            Ok(contents) => return Ok(Some(contents)),
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => return Err(error),
        }
    }
    Ok(None)
}

fn create_recovery_copy(root: &Path, suggested_name: &str, contents: &str) -> io::Result<String> {
    if !valid_name(suggested_name) {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "Invalid canvas name."));
    }
    let _lock = lock_writes(root)?;
    let stem = Path::new(suggested_name).file_stem().unwrap_or_default().to_string_lossy();
    for index in 1.. {
        let name = if index == 1 {
            suggested_name.to_owned()
        } else {
            format!("{stem} ({index}).excalidraw")
        };
        let path = root.join(&name);
        if !path.try_exists()? {
            atomic_write(&path, contents, || {
                if path.try_exists()? {
                    return Err(io::Error::new(io::ErrorKind::AlreadyExists, "Canvas already exists."));
                }
                Ok(())
            })?;
            return Ok(name);
        }
    }
    unreachable!()
}

#[tauri::command]
pub async fn list_directory_canvases() -> Result<Vec<String>, String> {
    let entries = fs::read_dir(directory().map_err(|error| error.to_string())?)
        .map_err(|error| error.to_string())?;
    let mut names = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|error| error.to_string())?;
        let Ok(name) = entry.file_name().into_string() else { continue };
        if valid_name(&name) && checked_file(&entry.path()).is_ok() {
            names.push(name);
        }
    }
    names.sort_unstable();
    Ok(names)
}

#[tauri::command]
pub async fn read_directory_canvas(name: String) -> Result<(String, String), String> {
    (|| {
        let path = board_path(&directory()?, &name)?;
        let contents = fs::read_to_string(path)?;
        let version = revision(&contents);
        Ok((contents, version))
    })().map_err(|error: io::Error| error.to_string())
}

#[tauri::command]
pub async fn write_directory_canvas(name: String, expected_revision: String, contents: String) -> Result<String, String> {
    directory().and_then(|root| replace_canvas(&root, &name, &expected_revision, &contents))
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn read_directory_drafts(name: String) -> Result<Vec<DraftEntry>, String> {
    directory().and_then(|root| read_drafts(&root, &name)).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn write_directory_draft(name: String, id: String, base_revision: String, contents: String) -> Result<(), String> {
    directory().and_then(|root| store_draft(&root, &name, &id, &base_revision, &contents))
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn remove_directory_draft(name: String, id: String, base_revision: String, expected_contents: String) -> Result<(), String> {
    directory().and_then(|root| discard_draft(&root, &name, &id, &base_revision, &expected_contents))
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn copy_directory_recovery(name: String, contents: String) -> Result<String, String> {
    directory().and_then(|root| create_recovery_copy(&root, &name, &contents))
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn read_directory_previous(name: String) -> Result<Option<String>, String> {
    directory().and_then(|root| previous_version(&root, &name)).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_folder() -> io::Result<PathBuf> {
        let root = std::env::temp_dir().join(format!(
            "excalidraw-directory-test-{}-{}",
            std::process::id(),
            TEMP_ID.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir(&root)?;
        Ok(root)
    }

    #[test]
    fn restricts_names_to_canvas_files() {
        assert!(valid_name("数字电路.excalidraw"));
        assert!(valid_name("CANVAS.EXCALIDRAW"));
        for name in ["../a.excalidraw", "a\\b.excalidraw", "C:a.excalidraw", ".tmp.excalidraw", "a.json"] {
            assert!(!valid_name(name));
        }
    }

    #[test]
    fn refuses_external_edits_and_preserves_the_last_distinct_save() -> io::Result<()> {
        let root = test_folder()?;
        let name = "test.excalidraw";
        let path = root.join(name);
        fs::write(&path, "old")?;
        let next = replace_canvas(&root, name, &revision("old"), "new")?;
        assert_eq!(next, revision("new"));
        assert!(replace_canvas(&root, name, &revision("old"), "stale").is_err());
        assert_eq!(replace_canvas(&root, name, &next, "new")?, next);
        assert_eq!(fs::read_to_string(&path)?, "new");
        assert_eq!(previous_version(&root, name)?.as_deref(), Some("old"));
        fs::remove_dir_all(root)
    }

    #[test]
    fn keeps_drafts_per_canvas_and_process_and_does_not_delete_updates() -> io::Result<()> {
        let root = test_folder()?;
        let name = "数字电路.excalidraw";
        store_draft(&root, name, "one", "base", "draft one")?;
        store_draft(&root, name, "two", "base", "draft two")?;
        store_draft(&root, "other.excalidraw", "two", "base", "other")?;
        discard_draft(&root, name, "one", "base", "older draft one")?;
        assert_eq!(read_drafts(&root, name)?.len(), 2);
        discard_draft(&root, name, "one", "base", "draft one")?;
        assert_eq!(read_drafts(&root, name)?[0].3, "draft two");
        assert_eq!(read_drafts(&root, "other.excalidraw")?.len(), 1);
        let saved_as = create_recovery_copy(&root, name, "draft two")?;
        let second_copy = create_recovery_copy(&root, name, "other")?;
        assert_ne!(saved_as, second_copy);
        assert_eq!(fs::read_to_string(root.join(saved_as))?, "draft two");
        fs::remove_dir_all(root)
    }
}
