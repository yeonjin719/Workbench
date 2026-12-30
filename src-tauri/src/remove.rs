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
    let main = Path::new(primary);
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
        if !matches!(
            path,
            "node_modules/" | ".astro/" | ".next/" | "dist/" | "coverage/" | ".DS_Store"
        ) {
            return Err(format!("로컬 전용 파일을 먼저 보관하세요.\n{path}"));
        }
        ignored.push(path)
    }
    let plan = json!({"dir":d,"branch":name,"head":head,"ignored":ignored,"main":primary});
    let Some(expected) = expected else {
        return Ok(plan);
    };
    if plan != serde_json::from_str::<Value>(expected).map_err(err)? {
        return Err("작업 상태가 변경되었습니다. 다시 확인하세요.".into());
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
    Ok(Value::Null)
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
    fs::write(main.join(".gitignore"), ".env\nnode_modules/\n").unwrap();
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
    fs::remove_file(dir.join(".env")).unwrap();
    fs::create_dir(dir.join("node_modules")).unwrap();
    assert!(check(Some(&plan)).is_err());
    check(Some(&check(None).unwrap().to_string())).unwrap();
    assert!(!dir.exists() && task.join("TASK.md").exists() && rev(&main, "feature").is_ok());
    fs::remove_dir_all(base).unwrap();
}
