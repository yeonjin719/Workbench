use super::*;

pub fn worktree(root: &Path, d: &Path, expected: Option<&str>) -> Result<Value> {
    let task = d.parent().ok_or("업무 경로 확인 필요")?;
    if task.parent() != Some(root)
        || !task.join("TASK.md").is_file()
        || d.canonicalize().map_err(err)? != d
        || !d.join(".git").is_file()
    {
        return Err("CurrentTasks 안의 별도 Git 워크트리만 삭제할 수 있습니다.".into());
    }
    let listing = git(d, &["worktree", "list", "--porcelain", "-z"])?;
    let mut entries = listing.split("\0\0");
    let primary = entries
        .next()
        .and_then(|x| x.split('\0').next())
        .and_then(|x| x.strip_prefix("worktree "))
        .ok_or("원본 저장소를 찾을 수 없습니다")?;
    let record = entries
        .find(|x| {
            x.split('\0')
                .next()
                .and_then(|x| x.strip_prefix("worktree "))
                == d.to_str()
        })
        .ok_or("원본 또는 미등록 경로는 삭제할 수 없습니다.")?;
    if record.split('\0').any(|s| s.starts_with("locked")) {
        return Err("잠긴 워크트리입니다.".into());
    }
    let head = rev(d, "HEAD")?;
    let name = branch(d)?;
    if name.is_empty() {
        return Err("브랜치에 연결되지 않은 작업은 삭제할 수 없습니다.".into());
    }
    let remotes = git(d, &["ls-remote", "--heads", "origin"])?;
    let reachable = git(
        d,
        &[
            "for-each-ref",
            "--contains",
            &head,
            "--format=%(objectname)",
            "refs/remotes/origin",
        ],
    )?;
    let tips: HashSet<_> = reachable.lines().collect();
    let pushed = remotes
        .lines()
        .filter_map(|l| l.split_once('\t'))
        .any(|(sha, _)| sha == head || tips.contains(sha));
    if !pushed {
        return Err(
            "원격 브랜치에 포함된 커밋인지 확인할 수 없습니다. 미푸시 이력을 확인하세요.".into(),
        );
    }
    let ignored = local_files(d)?;
    let plan = json!({"dir":d,"branch":name,"head":head,"ignored":ignored,"main":primary});
    let Some(expected) = expected else {
        return Ok(plan);
    };
    if plan != serde_json::from_str::<Value>(expected).map_err(err)? {
        return Err("작업 상태가 변경되었습니다. 다시 확인하세요.".into());
    }
    unregister(&plan)?;
    Ok(Value::Null)
}

fn local_files(d: &Path) -> Result<Vec<String>> {
    develop::clean(d)?;
    let status = git(
        d,
        &[
            "status",
            "--porcelain",
            "--ignored=matching",
            "-unormal",
            "-z",
        ],
    )?;
    let mut ignored = vec![];
    for item in status.split_terminator('\0') {
        let path = item.strip_prefix("!! ").ok_or("미커밋 변경이 있습니다.")?;
        ignored.push(path.to_owned())
    }
    Ok(ignored)
}

// Only called with a freshly validated plan from worktree().
fn unregister(plan: &Value) -> Result<()> {
    let main = Path::new(plan["main"].as_str().unwrap());
    let d = Path::new(plan["dir"].as_str().unwrap());
    if d.canonicalize().map_err(err)? != d
        || plan["head"] != rev(d, "HEAD")?
        || plan["branch"] != branch(d)?
        || plan["ignored"] != json!(local_files(d)?)
    {
        return Err("워크트리가 변경되었습니다. 다시 확인하세요.".into());
    }
    git(
        main,
        &[
            "worktree",
            "remove",
            "--",
            d.to_str().ok_or("경로 확인 필요")?,
        ],
    )?;
    Ok(())
}

pub fn task(
    root: &Path,
    dir: &Path,
    expected: Option<&Value>,
    trash: impl FnOnce(&Path) -> Result<()>,
) -> Result<Value> {
    use std::os::unix::fs::MetadataExt;
    if dir.parent() != Some(root)
        || dir.canonicalize().map_err(err)? != dir
        || !dir
            .join("TASK.md")
            .symlink_metadata()
            .map_err(err)?
            .is_file()
        || dir.join(".git").exists()
    {
        return Err("CurrentTasks 바로 아래의 작업 폴더만 삭제할 수 있습니다.".into());
    }
    let mut files = vec![];
    let mut trees = vec![];
    let mut entries = fs::read_dir(dir)
        .map_err(err)?
        .collect::<std::io::Result<Vec<_>>>()
        .map_err(err)?;
    entries.sort_by_key(|entry| entry.file_name());
    for entry in entries {
        let path = entry.path();
        let name = entry
            .file_name()
            .into_string()
            .map_err(|_| "파일 이름을 확인할 수 없습니다.")?;
        if entry.file_type().map_err(err)?.is_dir() && path.join(".git").exists() {
            if !path.join(".git").is_file() {
                return Err(format!(
                    "원본 Git 저장소를 폴더 밖으로 옮긴 뒤 다시 시도하세요.\n{name}"
                ));
            }
            let tree = worktree(root, &path, None).map_err(|e| format!("{name} · {e}"))?;
            trees.push(tree);
        } else {
            files.push(name);
        }
    }
    let plan = json!({"dir":dir, "inode":dir.metadata().map_err(err)?.ino().to_string(),"files":files,"trees":trees});
    let Some(expected) = expected else {
        return Ok(plan);
    };
    if &plan != expected {
        return Err("폴더 내용이 변경되었습니다. 삭제 항목을 다시 확인하세요.".into());
    }
    for (count, tree) in trees.iter().enumerate() {
        unregister(tree)
            .map_err(|e| format!("워크트리 {count}개 삭제 후 중단 · {}\n{e}", tree["dir"]))?;
    }
    if dir.canonicalize().map_err(err)? != dir
        || dir.metadata().map_err(err)?.ino().to_string() != plan["inode"]
    {
        return Err("작업 폴더 경로가 변경되어 휴지통 이동을 중단했습니다.".into());
    }
    trash(dir).map_err(|e| {
        format!(
            "워크트리 {}개 삭제 완료 · 폴더 휴지통 이동 실패\n{e}",
            trees.len()
        )
    })?;
    Ok(Value::Null)
}

#[test]
fn task_removal() {
    let base = std::env::temp_dir().join(format!("wb-trash-{}", std::process::id()));
    fs::create_dir(&base).unwrap();
    let base = base.canonicalize().unwrap();
    let root = base.join("CurrentTasks");
    let dir = create_task(&root, "sample").unwrap();
    let outside = create_task(&base, "outside").unwrap();
    let link = root.join("link");
    std::os::unix::fs::symlink(&outside, &link).unwrap();
    let preview = |p: &Path| task(&root, p, None, |_| panic!());
    assert!(preview(&outside).is_err() && preview(&link).is_err());
    let plan = preview(&dir).unwrap();
    std::os::unix::fs::symlink(&outside, dir.join("linked")).unwrap();
    assert!(task(&root, &dir, Some(&plan), |_| panic!()).is_err());
    let plan = preview(&dir).unwrap();
    assert_eq!(plan["files"], json!(["TASK.md", "linked"]));
    task(&root, &dir, Some(&plan), |p| {
        fs::rename(p, base.join("Trash")).map_err(err)
    })
    .unwrap();
    assert!(
        !dir.exists() && outside.join("TASK.md").exists() && base.join("Trash/TASK.md").exists()
    );
    fs::remove_dir_all(base).unwrap();
}

#[test]
fn removal_guards() {
    let base = std::env::temp_dir().join(format!("wb-remove-{}", std::process::id()));
    fs::create_dir(&base).unwrap();
    let base = base.canonicalize().unwrap();
    let task = base.join("CurrentTasks/test");
    let dir = task.join("work");
    fs::create_dir_all(&task).unwrap();
    fs::write(task.join("TASK.md"), "test").unwrap();
    let main = base.join("source");
    fs::create_dir(&main).unwrap();
    let run = |args: &[&str]| git(&main, args).unwrap();
    run(&["init", "-b", "main"]);
    for (k, v) in [
        ("user.name", "Workbench Test"),
        ("user.email", "local@example.invalid"),
        ("commit.gpgsign", "false"),
        ("core.hooksPath", "/dev/null"),
    ] {
        run(&["config", k, v]);
    }
    fs::write(main.join(".gitignore"), ".env\nnode_modules/\n*.pem\n").unwrap();
    run(&["add", ".gitignore"]);
    run(&["commit", "-m", "initial"]);
    run(&["init", "--bare", ".git/test-remote"]);
    run(&[
        "remote",
        "add",
        "origin",
        main.join(".git/test-remote").to_str().unwrap(),
    ]);
    run(&["worktree", "add", "-b", "feature", dir.to_str().unwrap()]);
    let root = base.join("CurrentTasks");
    let check = |expected: Option<&str>| worktree(&root, &dir, expected);
    assert!(worktree(&root, &main, None).is_err());
    assert!(check(None).is_err());
    run(&["push", "origin", "feature"]);
    let plan = check(None).unwrap().to_string();
    fs::write(dir.join("new"), "keep").unwrap();
    assert!(check(Some(&plan)).is_err());
    fs::rename(dir.join("new"), dir.join(".env")).unwrap();
    assert!(check(Some(&plan)).is_err());
    let with_env = check(None).unwrap();
    assert_eq!(with_env["ignored"], json!([".env"]));
    let key = "local.example.com-key.pem";
    fs::write(dir.join(key), "fixture").unwrap();
    assert!(check(Some(&with_env.to_string())).is_err());
    assert!(dir.join(key).exists());
    let preview = check(None).unwrap();
    assert!(preview["ignored"].as_array().unwrap().contains(&json!(key)));
    fs::create_dir(dir.join("node_modules")).unwrap();
    assert!(check(Some(&preview.to_string())).is_err());
    check(Some(&check(None).unwrap().to_string())).unwrap();
    assert!(!dir.exists() && task.join("TASK.md").exists() && rev(&main, "feature").is_ok());
    run(&["worktree", "add", dir.to_str().unwrap(), "feature"]);
    let preview = self::task(&root, &task, None, |_| panic!()).unwrap();
    assert_eq!(preview["trees"][0]["branch"], "feature");
    fs::write(dir.join("untracked"), "preserve").unwrap();
    assert!(self::task(&root, &task, Some(&preview), |_| panic!()).is_err());
    fs::remove_file(dir.join("untracked")).unwrap();
    self::task(&root, &task, Some(&preview), |p| {
        fs::rename(p, base.join("Trash")).map_err(err)
    })
    .unwrap();
    assert!(!task.exists() && rev(&main, "feature").is_ok());
    fs::remove_dir_all(base).unwrap();
}
