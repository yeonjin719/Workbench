use super::*;

fn target(d: &Path) -> Result<PathBuf> {
    let list = git(d, &["worktree", "list", "--porcelain", "-z"])?;
    for record in list.split("\0\0") {
        if record.split('\0').any(|s| s == "branch refs/heads/develop") {
            let path = record
                .split('\0')
                .next()
                .and_then(|s| s.strip_prefix("worktree "))
                .ok_or("develop 경로를 찾을 수 없습니다")?;
            let dir = fs::canonicalize(path).map_err(err)?;
            if branch(&dir)? != "develop" {
                return Err("develop 브랜치가 변경됐습니다".into());
            }
            return Ok(dir);
        }
    }
    Ok(d.to_owned())
}
pub(super) fn busy(d: &Path) -> Result<bool> {
    let path = git(d, &["rev-parse", "--absolute-git-dir"])?;
    let busy = [
        "MERGE_HEAD",
        "rebase-merge",
        "rebase-apply",
        "CHERRY_PICK_HEAD",
        "REVERT_HEAD",
        "sequencer",
    ]
    .iter()
    .any(|f| Path::new(path.trim()).join(f).exists());
    Ok(busy)
}
pub(super) fn clean(d: &Path) -> Result<()> {
    if busy(d)? || !git(d, &["status", "--porcelain"])?.is_empty() {
        return Err(format!(
            "미커밋 변경이나 진행 중인 Git 작업을 정리하세요.\n{}",
            d.display()
        ));
    }
    Ok(())
}
fn remote_heads(d: &Path, b: &str) -> Result<(String, String)> {
    let source = format!("refs/heads/{b}");
    let output = git(
        d,
        &[
            "ls-remote",
            "--heads",
            "origin",
            &source,
            "refs/heads/develop",
        ],
    )?;
    let find = |name: &str| {
        output
            .lines()
            .filter_map(|l| l.split_once('\t'))
            .find(|(_, r)| *r == name)
            .map(|(sha, _)| sha.to_string())
            .ok_or_else(|| format!("origin에 {name}이 없습니다. 푸시 여부를 확인하세요."))
    };
    Ok((find(&source)?, find("refs/heads/develop")?))
}
fn pending(d: &Path, from: &str, to: &str) -> Result<Vec<String>> {
    Ok(
        git(d, &["log", "--format=%h %s", &format!("{from}..{to}")])?
            .lines()
            .map(str::to_owned)
            .collect(),
    )
}
fn files(d: &Path, from: &str, to: &str) -> Result<String> {
    git(
        d,
        &["diff", "--numstat", "--no-renames", "-z", from, to, "--"],
    )
}
fn publish(d: &Path, upstream: &str, tip: &str) -> Result<Value> {
    if rev(d, "refs/heads/develop")? != tip || remote_heads(d, "develop")?.1 != upstream {
        return Err("develop이 변경되어 푸시하지 않았습니다. 다시 확인하세요.".into());
    }
    git(d, &["merge-base", "--is-ancestor", upstream, tip])
        .map_err(|_| "원격 develop을 먼저 반영하세요")?;
    if git(d, &["remote", "get-url", "--push", "--all", "origin"])?
        != git(d, &["remote", "get-url", "origin"])?
    {
        return Err("origin의 푸시 주소가 조회 주소와 다릅니다. 터미널에서 확인하세요.".into());
    }
    git(
        d,
        &[
            "push",
            "--no-follow-tags",
            "--recurse-submodules=no",
            "origin",
            &format!("{tip}:refs/heads/develop"),
        ],
    )?;
    Ok(json!(format!("origin/develop 푸시 완료 · {}", &tip[..8])))
}
static LOCK: Mutex<()> = Mutex::new(());

fn conflict(
    dir: &Path,
    base: &str,
    source: &str,
    branch: &str,
    tree: &str,
    stages: &str,
    active: bool,
) -> Result<Value> {
    let mut files = std::collections::BTreeMap::new();
    for row in stages.split_terminator('\0').take_while(|s| !s.is_empty()) {
        let (header, path) = row.split_once('\t').ok_or("충돌 파일 경로 확인 필요")?;
        let fields: Vec<_> = header.split_whitespace().collect();
        if fields.len() != 3 {
            return Err("충돌 파일 정보 확인 필요".into());
        }
        let entry = files.entry(path).or_insert(json!({"file":path}));
        match fields[2] {
            "1" => entry["ancestor"] = json!(fields[1]),
            "2" => entry["ours"] = json!(fields[1]),
            "3" => entry["theirs"] = json!(fields[1]),
            _ => return Err("충돌 단계 확인 필요".into()),
        }
    }
    Ok(
        json!({"conflict":true,"active":active,"target":dir,"base":base,"source":source,"branch":branch,"tree":tree,"files":files.into_values().collect::<Vec<_>>()}),
    )
}

fn active_conflict(dir: &Path) -> Result<Option<Value>> {
    if branch(dir)? != "develop" {
        return Ok(None);
    }
    let Ok(source) = rev(dir, "MERGE_HEAD") else {
        return Ok(None);
    };
    let stages = git(dir, &["ls-files", "--unmerged", "-z"])?;
    if stages.is_empty() {
        return Ok(None);
    }
    let tree = git(dir, &["rev-parse", "--verify", "AUTO_MERGE^{tree}"]).unwrap_or_default();
    conflict(
        dir,
        &rev(dir, "HEAD")?,
        &source,
        "MERGE_HEAD",
        tree.trim(),
        &stages,
        true,
    )
    .map(Some)
}

pub fn abort(d: &Path, expected: &str) -> Result<Value> {
    let _lock = LOCK
        .try_lock()
        .map_err(|_| "다른 develop 작업이 진행 중입니다")?;
    let dir = target(d)?;
    let current = active_conflict(&dir)?.ok_or("진행 중인 develop 충돌이 없습니다")?;
    if current != serde_json::from_str::<Value>(expected).map_err(err)? {
        return Err("대상 또는 충돌 상태가 바뀌었습니다. 다시 확인하세요.".into());
    }
    let tree = current["tree"].as_str().unwrap_or("");
    // Refuse to discard edits or staged resolutions made since Git wrote the conflict.
    if tree.is_empty()
        || rev(&dir, "MERGE_AUTOSTASH").is_ok()
        || git(&dir, &["diff", "--quiet", "--no-ext-diff", tree, "--"]).is_err()
        || git(
            &dir,
            &[
                "diff",
                "--cached",
                "--quiet",
                "--no-ext-diff",
                "--diff-filter=u",
                tree,
                "--",
            ],
        )
        .is_err()
    {
        return Err("충돌 이후의 수정 또는 저장 상태를 확인할 수 없어 취소하지 않았습니다. 터미널에서 확인하세요.".into());
    }
    git(&dir, &["merge", "--abort"])?;
    Ok(json!("develop 병합을 취소했습니다"))
}

pub fn apply(d: &Path, b: &str, expected: Option<&str>, push: bool) -> Result<Value> {
    let _lock = LOCK
        .try_lock()
        .map_err(|_| "다른 develop 작업이 진행 중입니다")?;
    let only_push = b == "develop" && push;
    if !only_push && (b.is_empty() || ["main", "master", "develop"].contains(&b) || branch(d)? != b)
    {
        return Err("병합할 작업 브랜치를 선택하세요".into());
    }
    let dir = target(d)?;
    if let Some(conflict) = active_conflict(&dir)? {
        return Ok(conflict);
    }
    if !only_push {
        clean(d)?;
    }
    if dir != d || branch(d)? == "develop" {
        clean(&dir)?;
    }
    let (source, upstream) = remote_heads(d, b)?;
    if !only_push && rev(d, "HEAD")? != source {
        return Err(format!(
            "로컬과 origin/{b}가 다릅니다. 커밋과 푸시 상태를 확인하세요."
        ));
    }
    if rev(d, &upstream).is_err() {
        git(
            d,
            &[
                "fetch",
                "--no-tags",
                "--no-write-fetch-head",
                "origin",
                "refs/heads/develop",
            ],
        )?;
    }
    let local = rev(d, "refs/heads/develop").ok();
    let mut base = &upstream;
    if let Some(head) = &local {
        if git(d, &["merge-base", "--is-ancestor", &upstream, head]).is_ok() {
            base = head;
        } else if git(d, &["merge-base", "--is-ancestor", head, &upstream]).is_err() {
            return Err("로컬과 원격 develop이 갈라졌습니다. 터미널에서 먼저 정리하세요.".into());
        }
    }
    if only_push && base == &upstream {
        return Err("로컬 develop에서 푸시할 커밋이 없습니다.".into());
    }
    let result = if only_push {
        git(d, &["rev-parse", &format!("{base}^{{tree}}")])?
    } else {
        let (clean, bytes) = command_output(
            d,
            "/usr/bin/git",
            &[
                "merge-tree",
                "--write-tree",
                "-z",
                "--no-messages",
                base,
                &source,
            ],
            true,
        )?;
        let output = String::from_utf8(bytes).map_err(err)?;
        let (tree, stages) = output
            .split_once('\0')
            .ok_or("병합 결과를 읽을 수 없습니다")?;
        if !clean {
            return conflict(&dir, base, &source, b, tree, stages, false);
        }
        tree.to_owned()
    };
    let tree = result.trim();
    let mut plan = json!({"tree":tree,"target":dir,"source":source,"upstream":upstream,"local":local,"branch":b});
    if let Some(expected) = expected {
        if plan != serde_json::from_str::<Value>(expected).map_err(err)? {
            return Err("대상 또는 원격 커밋이 바뀌었습니다. 내용을 다시 확인하세요.".into());
        }
        if only_push {
            return publish(&dir, &upstream, base);
        }
    } else {
        let incoming = if only_push {
            vec![]
        } else {
            pending(d, base, &source)?
        };
        let existing = pending(d, &upstream, base)?;
        let merge_commit = !incoming.is_empty()
            && git(d, &["merge-base", "--is-ancestor", base, &source]).is_err();
        let changes = if only_push {
            String::new()
        } else {
            files(d, base, tree)?
        };
        let outgoing = if existing.is_empty() {
            String::new()
        } else {
            files(d, &upstream, tree)?
        };
        plan["details"] = json!({
            "incoming":incoming,"existing":existing,"mergeCommit":merge_commit,
            "changes":changes,"outgoing":outgoing
        });
        return Ok(plan);
    }
    let merge = || -> Result<String> {
        if dir == d {
            if local.is_some() {
                git(d, &["checkout", "--no-overwrite-ignore", "develop"])?;
            } else {
                git(
                    d,
                    &[
                        "fetch",
                        "origin",
                        "refs/heads/develop:refs/remotes/origin/develop",
                    ],
                )?;
                git(
                    d,
                    &[
                        "checkout",
                        "--no-overwrite-ignore",
                        "-b",
                        "develop",
                        "--track",
                        "origin/develop",
                    ],
                )?;
            }
        }
        if branch(&dir)? != "develop" {
            return Err("대상 브랜치가 바뀌었습니다".into());
        }
        clean(&dir)?;
        git(
            &dir,
            &["pull", "--ff-only", "--no-rebase", "origin", "develop"],
        )?;
        git(
            &dir,
            &[
                "fetch",
                "--no-tags",
                "origin",
                &format!("refs/heads/{b}:refs/remotes/origin/{b}"),
            ],
        )?;
        let remote = format!("refs/remotes/origin/{b}");
        let current = remote_heads(&dir, b)?;
        if current != (source.clone(), upstream.clone())
            || rev(&dir, &remote)? != source
            || rev(&dir, "FETCH_HEAD")? != source
        {
            return Err("원격이 갱신되었습니다. 병합을 다시 확인하세요.".into());
        }
        git(&dir, &["merge-base", "--is-ancestor", &upstream, "HEAD"])
            .map_err(|_| "최신 origin/develop 반영을 확인할 수 없습니다")?;
        clean(&dir)?;
        if branch(&dir)? != "develop"
            || rev(&dir, "HEAD")? != *base
            || rev(&dir, &format!("refs/heads/{b}"))? != source
        {
            return Err("브랜치가 변경되었습니다. 다시 확인하세요.".into());
        }
        git(
            &dir,
            &[
                "merge",
                "--ff",
                "--no-overwrite-ignore",
                "--no-edit",
                &remote,
            ],
        )
    };
    if let Err(e) = merge() {
        if let Some(conflict) = active_conflict(&dir)? {
            return Ok(conflict);
        }
        return Err(format!(
            "병합 중단 · 작업 위치와 충돌 여부를 확인하세요.\n{}\n{}",
            dir.display(),
            e
        ));
    }
    if !push {
        return Ok(json!("로컬 develop 병합 완료 · 상단에서 develop 푸시 가능"));
    }
    let tip = rev(&dir, "refs/heads/develop")?;
    let parents = git(&dir, &["show", "-s", "--format=%P", &tip])?;
    let expected_tip = if git(&dir, &["merge-base", "--is-ancestor", base, &source]).is_ok() {
        tip == source
    } else {
        parents.trim() == format!("{base} {source}")
    };
    if !expected_tip || git(&dir, &["rev-parse", &format!("{tip}^{{tree}}")])?.trim() != tree {
        return Err("병합 결과가 예상과 달라 푸시하지 않았습니다. develop을 확인하세요.".into());
    }
    publish(&dir, &upstream, &tip).map_err(|e| format!("로컬 병합 완료 · 푸시 실패\n{e}"))
}

#[test]
fn merge_uses_latest_develop_and_pushes_only_when_requested() {
    let base = std::env::temp_dir().join(format!("wb-merge-{}", std::process::id()));
    fs::create_dir(&base).unwrap();
    let base = base.canonicalize().unwrap();
    let run = |args: &[&str]| git(&base, args).unwrap();
    run(&["init", "-b", "develop"]);
    for (k, v) in [
        ("user.name", "Workbench Test"),
        ("user.email", "local@example.invalid"),
        ("commit.gpgsign", "false"),
        ("core.hooksPath", "/dev/null"),
    ] {
        run(&["config", k, v]);
    }
    run(&["commit", "--allow-empty", "-m", "start"]);
    run(&["init", "--bare", ".git/test-remote"]);
    run(&[
        "remote",
        "add",
        "origin",
        base.join(".git/test-remote").to_str().unwrap(),
    ]);
    run(&["push", "origin", "develop"]);
    run(&["switch", "-c", "feature/ui"]);
    fs::write(base.join("feature"), "one").unwrap();
    run(&["add", "feature"]);
    run(&["commit", "-m", "feature"]);
    run(&["push", "origin", "feature/ui"]);
    let preview = || {
        let mut plan = apply(&base, "feature/ui", None, false).unwrap();
        assert!(!plan["details"]["incoming"].as_array().unwrap().is_empty());
        plan.as_object_mut().unwrap().remove("details");
        plan.to_string()
    };
    let merge = |p: &str| apply(&base, "feature/ui", Some(p), false);
    let dev = base.with_extension("develop");
    run(&["worktree", "add", dev.to_str().unwrap(), "develop"]);
    let stale = preview();
    run(&["switch", "-c", "teammate", "develop"]);
    fs::write(base.join("other"), "other").unwrap();
    run(&["add", "other"]);
    run(&["commit", "-m", "update remote develop"]);
    run(&["push", "origin", "HEAD:develop"]);
    let latest = rev(&base, "HEAD").unwrap();
    run(&["switch", "feature/ui"]);
    assert!(merge(&stale).is_err());
    assert!(apply(&base, "feature/ui", Some(&stale), true).is_err());
    assert!(!dev.join("feature").exists());
    fs::write(dev.join("untracked"), "keep").unwrap();
    assert!(apply(&base, "feature/ui", None, false).is_err());
    fs::remove_file(dev.join("untracked")).unwrap();
    merge(&preview()).unwrap();
    assert!(dev.join("other").exists() && dev.join("feature").exists());
    assert_eq!(branch(&base).unwrap(), "feature/ui");
    assert_eq!(remote_heads(&base, "feature/ui").unwrap().1, latest);
    let mut outgoing = apply(&base, "develop", None, true).unwrap();
    assert!(outgoing["details"]["outgoing"]
        .as_str()
        .unwrap()
        .contains("feature"));
    assert_eq!(outgoing["details"]["existing"].as_array().unwrap().len(), 2);
    outgoing.as_object_mut().unwrap().remove("details");
    let mut changed = outgoing.clone();
    changed["local"] = json!(latest);
    assert!(apply(&base, "develop", Some(&changed.to_string()), true).is_err());
    assert_eq!(remote_heads(&base, "develop").unwrap().1, latest);
    apply(&base, "develop", Some(&outgoing.to_string()), true).unwrap();
    assert!(apply(&base, "develop", None, true).is_err());
    assert_eq!(
        remote_heads(&base, "develop").unwrap().1,
        rev(&dev, "HEAD").unwrap()
    );
    run(&["worktree", "remove", dev.to_str().unwrap()]);
    run(&["commit", "--allow-empty", "-m", "local"]);
    assert!(apply(&base, "feature/ui", None, false).is_err());
    run(&["push", "origin", "feature/ui"]);
    apply(&base, "feature/ui", Some(&preview()), true).unwrap();
    assert_eq!(branch(&base).unwrap(), "develop");
    assert_eq!(
        remote_heads(&base, "feature/ui").unwrap().1,
        rev(&base, "HEAD").unwrap()
    );
    let path = base.join("two words.ts");
    fs::write(&path, "develop\n").unwrap();
    run(&["add", "."]);
    run(&["commit", "-m", "develop"]);
    run(&["push", "origin", "develop"]);
    run(&["switch", "feature/ui"]);
    fs::write(&path, "feature\n").unwrap();
    run(&["add", "."]);
    run(&["commit", "-m", "feature"]);
    run(&["push", "origin", "feature/ui"]);
    let preview = apply(&base, "feature/ui", None, false).unwrap();
    assert_eq!(preview["active"], false);
    assert_eq!(branch(&base).unwrap(), "feature/ui");
    assert_eq!(read(&path).unwrap(), "feature\n");
    assert_eq!(preview["files"][0]["file"], "two words.ts");
    assert_eq!(
        op(
            &base,
            &json!({"action":"content","base":preview["files"][0]["ours"]})
        )
        .unwrap(),
        "develop\n"
    );
    assert_eq!(
        op(
            &base,
            &json!({"action":"content","base":preview["files"][0]["theirs"]})
        )
        .unwrap(),
        "feature\n"
    );
    assert!(op(
        &base,
        &json!({"action":"mergeResult","base":preview["tree"],"file":"two words.ts"})
    )
    .unwrap()
    .as_str()
    .unwrap()
    .contains("<<<<<<<"));
    assert!(abort(&base, &preview.to_string()).is_err());
    run(&["switch", "develop"]);
    assert!(git(&base, &["merge", "feature/ui"]).is_err());
    let active = apply(&base, "develop", None, true).unwrap();
    assert_eq!(active["active"], true);
    assert_eq!(workspace_status(&base).unwrap()["merging"], true);
    assert!(abort(&base, &preview.to_string()).is_err());
    let original = read(&path).unwrap();
    fs::write(&path, "keep me").unwrap();
    assert!(abort(&base, &active.to_string()).is_err());
    assert_eq!(read(&path).unwrap(), "keep me");
    fs::write(&path, original).unwrap();
    abort(&base, &active.to_string()).unwrap();
    assert_eq!(read(&path).unwrap(), "develop\n");
    assert!(!busy(&base).unwrap());
    assert_eq!(workspace_status(&base).unwrap()["merging"], false);
    fs::remove_dir_all(base).unwrap();
}
