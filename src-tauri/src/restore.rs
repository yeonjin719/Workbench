use super::*;
use objc2_foundation::{NSFileManager, NSString, NSURL};
use std::os::unix::fs::MetadataExt;

pub(super) fn trash(path: &Path) -> Result<()> {
    let url = NSURL::fileURLWithPath(&NSString::from_str(path.to_str().ok_or("파일 경로 오류")?));
    NSFileManager::defaultManager()
        .trashItemAtURL_resultingItemURL_error(&url, None)
        .map_err(err)
}

pub(super) fn apply(
    d: &Path,
    plan: &Value,
    move_to_trash: impl Fn(&Path) -> Result<()>,
) -> Result<Value> {
    if develop::busy(d)? || !git(d, &["ls-files", "--unmerged", "-z"])?.is_empty() {
        return Err("충돌 또는 진행 중인 Git 작업을 먼저 정리하세요.".into());
    }
    let state = workspace_status(d)?;
    let one = plan["file"].as_str().ok_or("파일 범위 확인 필요")?;
    let rows: Vec<_> = state["changes"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|c| one.is_empty() || c["file"] == one)
        .collect();
    if rows.is_empty()
        || plan["head"] != state["head"]
        || plan["branch"] != state["branch"]
        || plan["changes"] != json!(rows)
    {
        return Err("확인 중 브랜치 또는 파일이 변경됐습니다. 새로고침 후 다시 확인하세요.".into());
    }
    let staged = plan["staged"] == true;
    let include_new = plan["untracked"] == true;
    let mut restore = Vec::new();
    let mut added = Vec::new();
    let mut trash_paths = Vec::new();
    let mut seen = HashSet::new();
    for c in &rows {
        let path = c["file"].as_str().unwrap();
        let untracked = c["code"] == "?";
        let in_index = c["kind"] == "staged";
        if (untracked && !include_new) || (in_index && !staged) || !seen.insert(path) {
            continue;
        }
        // Porcelain status lists the index entry before the worktree entry.
        let change = if in_index { c["code"].as_str() } else { None };
        if c["code"] == "A" && !in_index {
            return Err(format!(
                "추적 예약된 파일은 먼저 Stage를 해제하세요. · {path}"
            ));
        }
        let full = d.join(path);
        // Never replace a file or symlink blocking a deleted tracked path.
        for parent in full.ancestors().skip(1).take_while(|p| *p != d) {
            if parent.is_symlink() || parent.try_exists().map_err(err)? && !parent.is_dir() {
                return Err(format!("상위 폴더 경로가 변경됐습니다. · {path}"));
            }
        }
        let exists = full.try_exists().map_err(err)?;
        if full.is_symlink()
            || exists && !full.is_file()
            || path.ends_with("/")
            || path
                .split('/')
                .any(|p| matches!(p, "" | "." | ".." | ".git"))
        {
            return Err(format!("일반 파일만 되돌릴 수 있습니다. · {path}"));
        }
        if exists {
            file(d, path)?;
        }
        if change == Some("D") && exists {
            return Err(format!(
                "삭제 후 같은 경로에 생성된 파일을 먼저 옮겨주세요. · {path}"
            ));
        }
        if untracked || staged && change == Some("A") {
            if exists {
                let before = fs::symlink_metadata(&full).map_err(err)?;
                trash_paths.push((full, before));
            }
            if !untracked {
                added.push(path);
            }
        } else {
            restore.push(path);
        }
    }
    if restore.is_empty() && added.is_empty() && trash_paths.is_empty() {
        return Err("되돌릴 파일이 없습니다.".into());
    }
    let source = format!("--source={}", state["head"].as_str().unwrap());
    if staged && state["head"] == "(initial)" {
        return Err("첫 커밋 전에는 먼저 Stage를 해제하세요.".into());
    }
    if !restore.is_empty() {
        let mut args = vec!["restore", "--worktree"];
        if staged {
            args.extend(["--staged", &source]);
        }
        args.push("--");
        args.extend(restore);
        git(d, &args)?;
    }
    if !added.is_empty() {
        let mut args = vec!["restore", "--staged", &source, "--"];
        args.extend(added);
        git(d, &args)?;
    }
    for (path, before) in trash_paths {
        let now = fs::symlink_metadata(&path).map_err(err)?;
        if !now.is_file()
            || now.ino() != before.ino()
            || now.len() != before.len()
            || now.modified().map_err(err)? != before.modified().map_err(err)?
            || path.canonicalize().map_err(err)? != path
        {
            return Err("휴지통으로 이동할 파일이 변경됐습니다.".into());
        }
        move_to_trash(&path).map_err(|e| format!("휴지통 이동 실패 · {}\n{e}", path.display()))?;
    }
    Ok(json!("되돌리기 완료"))
}

#[test]
fn restores_only_confirmed_files() {
    let tmp = std::env::temp_dir().join(format!("wb-undo-{}", std::process::id()));
    fs::create_dir(&tmp).unwrap();
    let base = tmp.canonicalize().unwrap();
    let d = &base.join("repo");
    fs::create_dir(d).unwrap();
    git(d, &["init", "-b", "feature"]).unwrap();
    let file = "a [1].ts";
    fs::write(d.join(file), "base").unwrap();
    fs::write(d.join("a 1.ts"), "other").unwrap();
    git(d, &["add", "-A"]).unwrap();
    git(
        d,
        &[
            "-c",
            "user.email=local@example.invalid",
            "-c",
            "user.name=Test",
            "-c",
            "commit.gpgsign=false",
            "-c",
            "core.hooksPath=/dev/null",
            "commit",
            "-m",
            "base",
        ],
    )
    .unwrap();
    fs::write(d.join(file), "staged").unwrap();
    git(d, &["add", "--", file]).unwrap();
    fs::write(d.join(file), "edited").unwrap();
    fs::remove_file(d.join("a 1.ts")).unwrap();
    fs::write(d.join("new"), "untracked").unwrap();
    let plan = |path: &str, staged: bool, untracked: bool| {
        let mut s = workspace_status(d).unwrap();
        s["file"] = json!(path);
        s["staged"] = json!(staged);
        s["untracked"] = json!(untracked);
        s["changes"]
            .as_array_mut()
            .unwrap()
            .retain(|c| path.is_empty() || c["file"] == path);
        s
    };
    let run = |p: &Value| {
        apply(d, p, |f| {
            fs::rename(f, base.join(f.file_name().unwrap())).map_err(err)
        })
    };
    let stale = plan(file, false, false);
    fs::write(d.join(file), "external edit").unwrap();
    assert!(run(&stale).is_err());
    assert!(run(&plan("../repo", true, true)).is_err());
    assert_eq!(read(&d.join(file)).unwrap(), "external edit");
    run(&plan(file, false, false)).unwrap();
    assert_eq!(read(&d.join(file)).unwrap(), "staged");
    assert!(!d.join("a 1.ts").exists());
    run(&plan("", false, false)).unwrap();
    assert_eq!(read(&d.join("a 1.ts")).unwrap(), "other");
    assert_eq!(read(&d.join("new")).unwrap(), "untracked");
    assert_eq!(read(&d.join(file)).unwrap(), "staged");
    fs::write(d.join("added"), "added").unwrap();
    git(d, &["add", "--", "added"]).unwrap();
    fs::write(d.join(file), "unstaged").unwrap();
    run(&plan("", true, true)).unwrap();
    assert_eq!(read(&d.join(file)).unwrap(), "base");
    assert_eq!(read(&base.join("new")).unwrap(), "untracked");
    assert_eq!(read(&base.join("added")).unwrap(), "added");
    assert!(git(d, &["status", "--porcelain"]).unwrap().is_empty());
    fs::remove_dir_all(tmp).unwrap();
}
