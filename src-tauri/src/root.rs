use super::*;
use std::{ffi::CStr, os::unix::ffi::OsStrExt, sync::OnceLock};

extern "C" {
    fn wb_choose_root() -> *mut libc::c_char;
}

// Keep running terminals and task permissions on the same root until quit.
static ACTIVE: OnceLock<PathBuf> = OnceLock::new();

fn config() -> PathBuf {
    home().join("Library/Application Support/local.workbench.tasks/tasks-root")
}

fn validate(path: &Path) -> Result<()> {
    if !path.ends_with("CurrentTasks")
        || path.parent().and_then(Path::parent).is_none()
        || path.canonicalize().map_err(err)? != path
    {
        return Err("업무 폴더의 실제 경로를 확인하세요.".into());
    }
    fs::read_dir(path).map_err(err)?;
    Ok(())
}

pub fn load() -> Result<&'static Path> {
    let path = ACTIVE.get().ok_or("먼저 루트 폴더를 설정하세요.")?;
    validate(path)?;
    Ok(path)
}

fn save(selected: &Path, file: &Path) -> Result<PathBuf> {
    let mut path = selected.canonicalize().map_err(err)?;
    if !path.ends_with("CurrentTasks") {
        if path.parent().is_none() {
            return Err("작업 전용 폴더를 선택하세요.".into());
        }
        path.push("CurrentTasks");
        if !path.exists() {
            fs::create_dir(&path).map_err(err)?;
        }
    }
    validate(&path)?;
    fs::create_dir_all(file.parent().unwrap()).map_err(err)?;
    let tmp = file.with_extension("tmp");
    fs::write(&tmp, path.to_str().ok_or("폴더 이름을 확인하세요.")?).map_err(err)?;
    fs::rename(tmp, file).map_err(err)?;
    Ok(path)
}

pub fn setup(action: &str) -> Result<Value> {
    if action == "getRoot" {
        return match fs::read_to_string(config()) {
            Ok(path) => {
                let available = validate(Path::new(&path)).is_ok();
                if available {
                    ACTIVE.get_or_init(|| PathBuf::from(&path));
                }
                Ok(json!({"path":path, "available":available}))
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Value::Null),
            Err(e) => Err(err(e)),
        };
    }
    let selected = if action == "defaultRoot" {
        let path = home().join("Documents/Workbench");
        fs::create_dir_all(&path).map_err(err)?;
        path
    } else {
        let ptr = unsafe { wb_choose_root() };
        if ptr.is_null() {
            return Ok(Value::Null);
        }
        unsafe {
            let bytes = CStr::from_ptr(ptr).to_bytes();
            let path = PathBuf::from(std::ffi::OsStr::from_bytes(bytes));
            libc::free(ptr.cast());
            path
        }
    };
    let path = save(&selected, &config())?;
    ACTIVE.get_or_init(|| path.clone());
    Ok(json!(path))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saves_tasks_once_and_rejects_redirects() {
        let base = std::env::temp_dir().join(format!("wb-root-{}", std::process::id()));
        fs::create_dir(&base).unwrap();
        let file = base.join("config/root");
        let tasks = save(&base, &file).unwrap();
        assert_eq!(tasks, base.canonicalize().unwrap().join("CurrentTasks"));
        assert_eq!(save(&tasks, &file).unwrap(), tasks);
        let other = base.join("다른 폴더");
        fs::create_dir(&other).unwrap();
        std::os::unix::fs::symlink(&tasks, other.join("CurrentTasks")).unwrap();
        assert!(save(&other, &file).is_err());
        assert_eq!(PathBuf::from(fs::read_to_string(file).unwrap()), tasks);
        fs::remove_dir_all(base).unwrap();
    }
}
