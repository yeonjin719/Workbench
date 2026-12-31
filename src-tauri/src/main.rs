use portable_pty::{CommandBuilder, MasterPty, PtySize};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::Mutex,
    thread,
};
use tauri::{Emitter, State};

type Result<T> = std::result::Result<T, String>;
fn err(e: impl ToString) -> String {
    e.to_string()
}
fn home() -> PathBuf {
    PathBuf::from(std::env::var_os("HOME").unwrap())
}
mod root;
fn read(p: &Path) -> Result<String> {
    let m = p.metadata().map_err(err)?;
    if !m.is_file() || m.len() > 2_000_000 {
        return Err("2MB 이하의 텍스트 파일만 지원합니다".into());
    }
    let s = fs::read_to_string(p).map_err(err)?;
    if s.contains('\0') {
        return Err("바이너리 파일입니다".into());
    }
    Ok(s)
}
fn create_task(base: &Path, name: &str) -> Result<PathBuf> {
    let name = name.trim();
    if name.is_empty()
        || name.starts_with('.')
        || name.contains(['/', ':', '\\'])
        || name.chars().any(char::is_control)
    {
        return Err("폴더 이름은 한 줄로 입력하고 경로 구분자는 빼주세요".into());
    }
    fs::create_dir_all(base).map_err(err)?;
    let dir = base.join(name);
    fs::create_dir(&dir).map_err(|e| {
        if e.kind() == std::io::ErrorKind::AlreadyExists {
            "이미 같은 이름의 폴더나 파일이 있습니다".into()
        } else {
            err(e)
        }
    })?;
    let notes = dir.join("TASK.md");
    if let Err(e) = fs::File::create_new(&notes).and_then(|mut f| writeln!(f, "# {name}")) {
        let _ = fs::remove_dir(&dir);
        return Err(err(e));
    }
    Ok(dir)
}
fn task_folder(dir: &Path) -> bool {
    dir.join("TASK.md").is_file() && root::load().is_ok_and(|base| dir.parent() == Some(base))
}
fn task_links(notes: &str) -> String {
    notes
        .split("https://github.com/")
        .skip(1)
        .filter_map(|link| {
            let (repo, rest) = link.split_once("/pull/")?;
            if repo.split('/').count() != 2
                || !repo
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"-_./".contains(&c))
            {
                return None;
            }
            let number = rest
                .split(|c: char| !c.is_ascii_digit())
                .next()?
                .parse::<i32>()
                .ok()?;
            (number > 0).then(|| format!("{repo}/{number}"))
        })
        .collect::<Vec<_>>()
        .join(" ")
}
fn task_pr(links: &str, remote: &str) -> Option<i32> {
    let mut matches = links.split_whitespace().filter_map(|link| {
        let (repo, number) = link.rsplit_once('/')?;
        if !repo.eq_ignore_ascii_case(remote) {
            return None;
        }
        number.parse::<i32>().ok().filter(|n| *n > 0)
    });
    let first = matches.next()?;
    matches.all(|n| n == first).then_some(first)
}
fn select_pr(repo: &Value) -> Result<Value> {
    let prs = repo["pullRequests"]["nodes"]
        .as_array()
        .ok_or("PR 목록 확인 실패")?;
    Ok(prs
        .iter()
        .chain([&repo["taskPR"]])
        .find(|p| p["state"] == "OPEN")
        .or_else(|| prs.first())
        .cloned()
        .unwrap_or(Value::Null))
}
fn scan(base: &Path) -> Result<Value> {
    let mut tasks = vec![];
    for e in fs::read_dir(base).map_err(err)?.flatten() {
        let task = e.path();
        if !task.join("TASK.md").is_file() || task.is_symlink() {
            continue;
        }
        let mut folders = vec![];
        let mut seen = HashSet::new();
        let mut candidates = vec![];
        for item in fs::read_dir(&task).map_err(err)?.flatten() {
            let p = item.path();
            if p.extension().is_some_and(|x| x == "code-workspace") {
                if let Ok(workspace) = serde_json::from_str::<Value>(&read(&p).unwrap_or_default())
                {
                    for f in workspace["folders"].as_array().into_iter().flatten() {
                        if let Some(path) = f["path"].as_str() {
                            candidates.push((task.join(path), f["name"].clone()))
                        }
                    }
                }
            }
            if p.is_dir() {
                folders.push(p)
            }
        }
        folders.sort();
        candidates.extend(folders.into_iter().map(|p| (p, Value::Null)));
        let notes = read(&task.join("TASK.md")).unwrap_or_default();
        let links = task_links(&notes);
        let mut repos = vec![];
        for (p, name) in candidates {
            let Ok(dir) = p.canonicalize() else { continue };
            if !dir.starts_with(base.parent().unwrap())
                || !dir.join(".git").exists()
                || !seen.insert(dir.clone())
            {
                continue;
            }
            let installed = dir.join("node_modules").is_dir();
            let version = [".nvmrc", ".node-version"]
                .iter()
                .find_map(|v| read(&dir.join(v)).ok());
            repos.push(json!({"taskLinks":links,"dir":dir,"name":name.as_str().unwrap_or_else(||dir.file_name().unwrap().to_str().unwrap_or("?")),"linked":!dir.starts_with(&task),"installed":installed,"version":version}));
        }
        tasks.push(json!({"dir":task,"title":notes.lines().next().unwrap_or("").trim_start_matches('#').trim(),"repos":repos}));
    }
    tasks.sort_by_key(|t| t["dir"].to_string());
    Ok(json!(tasks))
}
fn file(dir: &Path, name: &str) -> Result<PathBuf> {
    let p = dir.join(name);
    if !p.is_symlink()
        && p.canonicalize().is_ok_and(|real| real.starts_with(dir))
        && !name.split('/').any(|x| x == ".." || x == ".git")
        && !name.starts_with('/')
    {
        Ok(p)
    } else {
        Err(format!("열 수 없는 경로 · {name}"))
    }
}
fn run(dir: &Path, bin: &str, args: &[&str]) -> Result<String> {
    String::from_utf8(run_bytes(dir, bin, args)?).map_err(err)
}
fn run_bytes(dir: &Path, bin: &str, args: &[&str]) -> Result<Vec<u8>> {
    command_output(dir, bin, args, false).map(|(_, bytes)| bytes)
}
fn ripgrep(dir: &Path, args: &[&str]) -> Result<String> {
    let helper = std::env::current_exe().map_err(err)?.with_file_name("rg");
    if !helper.is_file() {
        return Err("앱에 내장된 검색 도구(rg)가 없습니다. Workbench를 다시 설치하세요.".into());
    }
    // ripgrep exits with 1 for an empty file list or no matches.
    let (_, bytes) = command_output(dir, helper, args, true)?;
    String::from_utf8(bytes).map_err(err)
}
fn command_output(
    dir: &Path,
    bin: impl AsRef<std::ffi::OsStr>,
    args: &[&str],
    allow_one: bool,
) -> Result<(bool, Vec<u8>)> {
    let mut cmd = Command::new(bin);
    cmd.current_dir(dir)
        .args(args)
        .env(
            "PATH",
            format!(
                "/opt/homebrew/bin:/usr/local/bin:{}",
                std::env::var("PATH").unwrap_or_default()
            ),
        )
        .env("GH_PROMPT_DISABLED", "1")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_LITERAL_PATHSPECS", "1")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = cmd.spawn().map_err(err)?;
    let mut stderr = child.stderr.take().unwrap();
    let errors = thread::spawn(move || {
        let mut buf = vec![];
        let _ = stderr.read_to_end(&mut buf);
        buf
    });
    let mut bytes = vec![];
    child
        .stdout
        .take()
        .unwrap()
        .take(4_000_001)
        .read_to_end(&mut bytes)
        .map_err(err)?;
    if bytes.len() > 4_000_000 {
        let _ = child.kill();
    }
    let status = child.wait().map_err(err)?;
    let msg = String::from_utf8_lossy(&errors.join().unwrap_or_default()).into_owned();
    if bytes.len() > 4_000_000 {
        return Err("결과가 4MB를 초과합니다. 검색 범위를 줄이거나 터미널을 이용하세요.".into());
    }
    if !status.success() && !(allow_one && status.code() == Some(1)) {
        return Err(format!("{}\n{}", msg, String::from_utf8_lossy(&bytes))
            .trim()
            .to_owned());
    }
    Ok((status.success(), bytes))
}
fn git(d: &Path, args: &[&str]) -> Result<String> {
    run(d, "/usr/bin/git", args)
}
fn branch(d: &Path) -> Result<String> {
    Ok(git(d, &["branch", "--show-current"])?.trim().into())
}
fn rev(d: &Path, r: &str) -> Result<String> {
    if r.starts_with('-') || r.is_empty() {
        return Err("브랜치를 선택하세요".into());
    }
    Ok(
        git(d, &["rev-parse", "--verify", &format!("{r}^{{commit}}")])?
            .trim()
            .into(),
    )
}
fn comparison_base(d: &Path, target: &str) -> Result<(String, &'static str)> {
    let current = branch(d)?;
    let resolve = |name: &str| {
        [format!("origin/{name}"), name.to_owned()]
            .into_iter()
            .find(|r| rev(d, r).is_ok())
    };
    if !target.is_empty() {
        return resolve(target)
            .map(|base| (base, "PR 대상"))
            .ok_or_else(|| {
                format!("PR 대상 {target}을 찾을 수 없습니다. Fetch하거나 비교 기준을 선택하세요")
            });
    }
    let log = git(
        d,
        &[
            "reflog",
            "show",
            "--format=%gs",
            &format!("refs/heads/{current}"),
        ],
    )
    .unwrap_or_default();
    if let Some(from) = log
        .lines()
        .last()
        .and_then(|line| line.strip_prefix("branch: Created from "))
    {
        let name = from
            .trim_start_matches("refs/heads/")
            .trim_start_matches("refs/remotes/")
            .trim_start_matches("origin/");
        if name != current && name != "HEAD" {
            if let Some(base) = resolve(name) {
                return Ok((base, "브랜치 생성 기준"));
            }
        }
    }
    if let Ok(default) = git(d, &["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]) {
        if rev(d, default.trim()).is_ok() {
            return Ok((default.trim().into(), "원격 기본 브랜치"));
        }
    }
    ["main", "master", "develop"]
        .into_iter()
        .find_map(resolve)
        .map(|base| (base, "기본 후보"))
        .ok_or_else(|| "비교할 브랜치를 직접 선택하세요".into())
}
fn load_threads(d: &Path, id: &str, query: &str) -> Result<Vec<Value>> {
    load_nodes(d, id, query, "reviewThreads")
}
fn load_nodes(d: &Path, id: &str, query: &str, field: &str) -> Result<Vec<Value>> {
    let data = run(
        d,
        "/opt/homebrew/bin/gh",
        &[
            "api",
            "graphql",
            "--hostname",
            "github.com",
            "--paginate",
            "--slurp",
            "-f",
            &format!("id={id}"),
            "-f",
            &format!("query={query}"),
        ],
    )?;
    let pages: Vec<Value> = serde_json::from_str(&data).map_err(err)?;
    let mut result = Vec::new();
    for page in pages {
        result.extend_from_slice(
            page["data"]["node"][field]["nodes"]
                .as_array()
                .ok_or("GitHub 목록 조회 실패")?,
        );
    }
    Ok(result)
}
fn workspace_status(d: &Path) -> Result<Value> {
    use std::os::unix::fs::MetadataExt;
    let raw = git(
        d,
        &["status", "-bz", "--porcelain=v2", "--no-renames", "-uall"],
    )?;
    let mut head = "";
    let mut branch = "";
    let mut sync = Vec::new();
    let mut changes = Vec::new();
    for record in raw.split_terminator('\0') {
        if let Some(oid) = record.strip_prefix("# branch.oid ") {
            head = oid;
            continue;
        }
        if let Some(head) = record.strip_prefix("# branch.head ") {
            branch = head;
            continue;
        }
        if let Some(counts) = record.strip_prefix("# branch.ab ") {
            for n in counts
                .split_whitespace()
                .filter(|n| !matches!(*n, "+0" | "-0"))
            {
                sync.push(n.replace('+', "↑").replace('-', "↓"));
            }
            continue;
        }
        if record.starts_with("# ") {
            continue;
        }
        // Split only the fixed fields so paths retain spaces and newlines.
        let (xy, path, index, staged) = if let Some(path) = record.strip_prefix("? ") {
            (".?", path, "", String::new())
        } else {
            let count = if record.starts_with("u ") { 11 } else { 9 };
            let fields: Vec<_> = record.splitn(count, ' ').collect();
            if fields.len() != count || fields[1].len() != 2 {
                return Err("Git 상태 형식 오류".into());
            }
            (
                fields[1],
                fields[count - 1],
                &record[..record.len() - fields[count - 1].len()],
                format!("{} {} {} {}", fields[3], fields[4], fields[6], fields[7]),
            )
        };
        let (x, y) = xy.split_at(1);
        if x != "." {
            changes.push(json!({"kind":"staged","file":path,"code":x,"stamp":staged}));
        }
        if y != "." {
            let disk = fs::symlink_metadata(d.join(path))
                .map(|m| format!("{}:{}:{}:{}", m.ino(), m.len(), m.mtime(), m.mtime_nsec()))
                .unwrap_or_default();
            changes
                .push(json!({"kind":"work","file":path,"code":y,"stamp":format!("{index}{disk}")}));
        }
    }
    let merging = branch == "develop"
        && raw
            .split_terminator('\0')
            .any(|record| record.starts_with("u "))
        && rev(d, "MERGE_HEAD").is_ok();
    Ok(
        json!({"head":head,"branch":branch,"sync":sync.join(", "),"changes":changes,"merging":merging}),
    )
}

fn op(d: &Path, a: &Value) -> Result<Value> {
    let s = |k: &str| a[k].as_str().unwrap_or("");
    let f = s("file");
    let base = s("base");
    let action = s("action");
    let output = match action {
        "abortDevelop" => return develop::abort(d, s("plan")),
        "mergeResult"
            if matches!(base.len(), 40 | 64) && base.bytes().all(|b| b.is_ascii_hexdigit()) =>
        {
            git(d, &["cat-file", "blob", &format!("{base}:{f}")])?
        }
        "previewDevelop" => return develop::apply(d, s("branch"), None, false),
        "mergeDevelop" => {
            return develop::apply(d, s("branch"), Some(s("plan")), s("push") == "yes")
        }
        "previewDevelopPush" => return develop::apply(d, "develop", None, true),
        "pushDevelop" => return develop::apply(d, "develop", Some(s("plan")), true),
        "finder" if d.is_dir() => {
            let target = if f.is_empty() {
                d.to_owned()
            } else {
                file(d, f)?
            };
            run(
                d,
                "/usr/bin/open",
                &["-R", target.to_str().ok_or("경로 확인 필요")?],
            )?
        }
        "link" if s("text").starts_with("https://") || s("text").starts_with("http://") => {
            run(d, "/usr/bin/open", &[s("text")])?
        }
        "mine" => {
            let filter = match s("filter") {
                "open" => "is:open",
                "merged" => "is:merged",
                "closed" => "is:closed is:unmerged",
                _ => return Err("PR 상태 확인 필요".into()),
            };
            let filter = format!("filter=is:pr author:@me {filter} sort:updated-desc");
            let query = format!("query={}", include_str!("mine.graphql"));
            let after = format!("after={}", s("after"));
            let mut args = vec![
                "api",
                "graphql",
                "--hostname",
                "github.com",
                "-f",
                &filter,
                "-f",
                &query,
            ];
            if !s("after").is_empty() {
                args.extend(["-f", &after]);
            }
            let value: Value =
                serde_json::from_str(&run(d, "/opt/homebrew/bin/gh", &args)?).map_err(err)?;
            let login = value["data"]["viewer"]["login"]
                .as_str()
                .ok_or("GitHub 계정 확인 필요")?;
            let mut result = value["data"]["search"].clone();
            result["nodes"]
                .as_array_mut()
                .ok_or("PR 조회 실패")?
                .retain(|p| p["author"]["login"] == login);
            return Ok(result);
        }
        "prDetail" => {
            let data = run(
                d,
                "/opt/homebrew/bin/gh",
                &[
                    "api",
                    "graphql",
                    "--hostname",
                    "github.com",
                    "-f",
                    &format!("id={}", s("id")),
                    "-f",
                    concat!(
                        "query=query($id:ID!){ node(id:$id){ ...Detail } }\n",
                        include_str!("detail.graphql")
                    ),
                ],
            )?;
            let value: Value = serde_json::from_str(&data).map_err(err)?;
            if !value["data"]["node"]["id"].is_string() {
                return Err("PR을 열 수 없습니다".into());
            }
            return Ok(value["data"]["node"].clone());
        }
        "copyPR" => {
            let url = s("url");
            if !url.starts_with("https://github.com/")
                || !url.contains("/pull/")
                || url.chars().any(char::is_whitespace)
            {
                return Err("PR 주소 확인 필요".into());
            }
            let mut child = Command::new("/usr/bin/pbcopy")
                .stdin(Stdio::piped())
                .spawn()
                .map_err(err)?;
            child
                .stdin
                .take()
                .unwrap()
                .write_all(url.as_bytes())
                .map_err(err)?;
            if !child.wait().map_err(err)?.success() {
                return Err("복사 실패".into());
            }
            String::new()
        }
        "reply" => {
            let body = s("text").trim();
            if body.is_empty() || body.chars().count() > 65536 || s("id").is_empty() {
                return Err("답글 내용과 대상을 확인하세요.".into());
            }
            let payload = json!({"query":include_str!("reply.graphql"),"variables":{"thread":s("id"),"body":body}});
            let mut child = Command::new("/opt/homebrew/bin/gh")
                .current_dir(d)
                .args(["api", "graphql", "--hostname", "github.com", "--input", "-"])
                .env("GH_PROMPT_DISABLED", "1")
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn()
                .map_err(err)?;
            child
                .stdin
                .take()
                .unwrap()
                .write_all(payload.to_string().as_bytes())
                .map_err(err)?;
            let out = child.wait_with_output().map_err(err)?;
            if !out.status.success() {
                return Err(String::from_utf8_lossy(&out.stderr).to_string());
            }
            let value: Value = serde_json::from_slice(&out.stdout).map_err(err)?;
            let comment = &value["data"]["addPullRequestReviewThreadReply"]["comment"];
            if !comment["url"].is_string() {
                return Err("GitHub 답글 상태를 확인하세요.".into());
            }
            return Ok(comment.clone());
        }
        "prFiles" => {
            return Ok(Value::Array(load_nodes(
                d,
                s("id"),
                include_str!("files.graphql"),
                "files",
            )?))
        }
        "activity" => return activity::recent(),
        "recentChat" => {
            let sessions = activity::recent()?;
            let cwd = sessions
                .as_array()
                .and_then(|rows| rows.iter().find(|r| r["id"] == s("id")))
                .and_then(|r| r["cwd"].as_str())
                .ok_or("최근 세션 목록을 다시 확인하세요")?;
            return activity::chat(Path::new(cwd), s("id"), s("stamp"));
        }
        "chatThreads" => return activity::threads(d),
        "chat" => return activity::chat(d, s("id"), s("stamp")),
        "pinWaiting" => return notifications::waiting(s("items")),
        "notifyDone" => return notifications::send(s("id"), s("folder")),
        "notificationTarget" => return notifications::take(),
        "threads" => {
            return Ok(Value::Array(load_threads(
                d,
                s("id"),
                include_str!("threads.graphql"),
            )?))
        }
        "pr" | "prStatus" => {
            let head = branch(d)?;
            if head.is_empty() || head != s("branch") {
                return Err("브랜치가 바뀌었습니다".into());
            }
            let origin = git(d, &["remote", "get-url", "origin"])?;
            let name = origin.trim().trim_end_matches(".git");
            let remote = [
                "https://github.com/",
                "git@github.com:",
                "ssh://git@github.com/",
            ]
            .iter()
            .find_map(|prefix| name.strip_prefix(prefix))
            .ok_or("GitHub origin이 필요합니다")?;
            let linked = task_pr(s("taskLinks"), remote);
            let (owner, repo) = remote.split_once('/').ok_or("저장소 이름 확인 필요")?;
            let data = run(
                d,
                "/opt/homebrew/bin/gh",
                &[
                    "api",
                    "graphql",
                    "--hostname",
                    "github.com",
                    "-f",
                    &format!("owner={owner}"),
                    "-f",
                    &format!("name={repo}"),
                    "-f",
                    &format!("head={head}"),
                    "-F",
                    &format!("number={}", linked.unwrap_or(1)),
                    "-F",
                    &format!("linked={}", linked.is_some()),
                    "-f",
                    &format!(
                        "query={}",
                        if action == "prStatus" {
                            concat!(include_str!("pr.graphql"),"fragment Detail on PullRequest { number state headRefName isDraft reviewDecision latestReviews(last:50){nodes{state}} }")
                        } else {
                            concat!(include_str!("pr.graphql"), include_str!("detail.graphql"))
                        }
                    ),
                ],
            )?;
            let value: Value = serde_json::from_str(&data).map_err(err)?;
            let mut pr = select_pr(&value["data"]["repository"])?;
            if pr["state"] == "OPEN" {
                let states = pr["threadStates"].take();
                let nodes = if states["pageInfo"]["hasNextPage"] == true {
                    load_threads(
                        d,
                        pr["id"].as_str().ok_or("PR ID 확인 실패")?,
                        include_str!("thread-states.graphql"),
                    )?
                } else {
                    states["nodes"].as_array().cloned().unwrap_or_default()
                };
                pr["unresolvedCount"] =
                    json!(nodes.iter().filter(|t| t["isResolved"] == false).count());
            }
            return Ok(json!({"pr":pr,"head":rev(d,"HEAD")?}));
        }
        "unpushed" => git(d, &["log", "--format=%H", "@{upstream}..HEAD"])?,
        "read" => read(&file(d, f)?)?,
        "save" => {
            let p = file(d, f)?;
            if read(&p)? != s("before") {
                return Err(
                    "외부 변경 감지. 저장을 중단했습니다. 수정 내용을 복사한 후 다시 여세요."
                        .into(),
                );
            }
            let tmp = p.with_file_name(format!(".workbench-{}-tmp", std::process::id()));
            let mut out = fs::File::create_new(&tmp).map_err(err)?;
            let result = (|| {
                out.set_permissions(p.metadata()?.permissions())?;
                out.write_all(s("text").as_bytes())?;
                out.sync_all()?;
                std::io::Result::Ok(())
            })();
            if let Err(e) = result {
                let _ = fs::remove_file(tmp);
                return Err(err(e));
            }
            if read(&p)? != s("before") {
                let _ = fs::remove_file(tmp);
                return Err("저장 중 외부 변경 감지".into());
            }
            fs::rename(&tmp, p).map_err(err)?;
            String::new()
        }
        "status" => return workspace_status(d),
        "restore" => {
            return restore::apply(
                d,
                &serde_json::from_str(s("plan")).map_err(err)?,
                restore::trash,
            )
        }
        "files" => ripgrep(
            d,
            &[
                "--files",
                "--hidden",
                "-0",
                "-g",
                "!.git",
                "-g",
                "!node_modules",
                "-g",
                "!.next",
                "-g",
                "!dist",
                "-g",
                "!.astro",
            ],
        )?,
        "search" => ripgrep(
            d,
            &[
                "--no-heading",
                "-n",
                "-F",
                "--max-columns",
                "300",
                "-g",
                "!node_modules",
                "--",
                s("query"),
                ".",
            ],
        )?,
        "stats" => return insights::stats(d, base, s("end")),
        "image" => insights::image(d, f, base, s("source"))?,
        "blame" => return insights::blame(d, f, base, s("line")),
        "log" => {
            let mut args = vec![
                "log",
                "--topo-order",
                "--no-color",
                "--decorate=short",
                "-150",
                "--format=%P%x09%H%x09%cs%x09%an%x09%D%x09%s",
            ];
            if s("scope") == "all" {
                args.extend(["--branches", "--remotes", "HEAD"]);
            }
            git(d, &args)?
        }
        "branches" => git(
            d,
            &[
                "for-each-ref",
                "--format=%(refname:short)",
                "refs/heads",
                "refs/remotes",
            ],
        )?,
        "commitFiles" => {
            let data = git(
                d,
                &[
                    "show",
                    "--format=",
                    "--diff-merges=first-parent",
                    "--no-renames",
                    "--raw",
                    "--numstat",
                    "-z",
                    "--no-abbrev",
                    "--no-ext-diff",
                    &rev(d, base)?,
                ],
            )?;
            // With renames disabled Git emits a raw header and path per file, then a numstat record per file.
            let fields: Vec<_> = data.split_terminator('\0').collect();
            let mut files = Vec::new();
            if fields.len() % 3 != 0 {
                return Err("커밋 파일 목록 형식을 확인하세요".into());
            }
            let (raw, stats) = fields.split_at(fields.len() / 3 * 2);
            for (entry, stat) in raw.chunks_exact(2).zip(stats) {
                let header: Vec<_> = entry[0].split_whitespace().collect();
                let nums: Vec<_> = stat.splitn(3, '\t').collect();
                if header.len() != 5 || nums.len() != 3 || nums[2] != entry[1] {
                    return Err("Git 변경 경로를 대조할 수 없습니다".into());
                }
                files.push(json!({"file":entry[1],"old":header[2],"new":header[3],"code":header[4],"add":nums[0],"del":nums[1]}));
            }
            return Ok(json!(files));
        }
        "content"
            if matches!(base.len(), 40 | 64) && base.bytes().all(|b| b.is_ascii_hexdigit()) =>
        {
            if base.bytes().all(|b| b == b'0') {
                String::new()
            } else {
                git(d, &["cat-file", "blob", base])?
            }
        }
        "range" => {
            let (base, reason) = if base == "@branch" {
                comparison_base(d, s("prBase"))?
            } else {
                (base.to_owned(), "직접 선택")
            };
            let end = rev(d, "HEAD")?;
            let start = git(d, &["merge-base", &end, &rev(d, &base)?])?;
            let files = git(
                d,
                &[
                    "diff",
                    "--raw",
                    "--no-abbrev",
                    "-z",
                    "--no-renames",
                    start.trim(),
                    &end,
                    "--",
                ],
            )?;
            return Ok(
                json!({"base":base,"reason":reason,"start":start.trim(),"end":end,"files":files}),
            );
        }
        "blob" => {
            let id = if base.is_empty() {
                String::new()
            } else {
                rev(d, base)?
            };
            git(d, &["show", &format!("{id}:{f}")])?
        }
        "add" | "unstage" | "commit" | "pull" | "push" | "fetch" => {
            let b = branch(d)?;
            if b.is_empty() || s("branch") != b {
                return Err("현재 브랜치를 다시 확인하세요".into());
            }
            match action {
                "add" => git(d, &["add", "--", f])?,
                "unstage" => git(d, &["restore", "--staged", "--", f])?,
                "commit" | "push" if ["develop", "main", "master"].contains(&b.as_str()) => {
                    return Err(format!("{b} 보호 브랜치입니다. 작업 브랜치를 확인하세요."))
                }
                "commit" => git(d, &["commit", "-m", s("text")])?,
                "pull" => git(d, &["pull", "--ff-only"])?,
                "push" => git(
                    d,
                    &["push", "origin", &format!("refs/heads/{b}:refs/heads/{b}")],
                )?,
                _ => git(d, &["fetch", "origin"])?,
            }
        }
        _ => return Err("지원하지 않는 작업".into()),
    };
    Ok(json!(output))
}
#[derive(Default)]
struct Workspace(Mutex<HashSet<PathBuf>>);
#[tauri::command]
async fn request(a: Value, workspace: State<'_, Workspace>) -> Result<Value> {
    if matches!(
        a["action"].as_str(),
        Some(
            "activity"
                | "recentChat"
                | "pinWaiting"
                | "notifyDone"
                | "notificationTarget"
                | "prFiles"
                | "mine"
                | "prDetail"
                | "reply"
                | "threads"
                | "link"
                | "copyPR"
        )
    ) {
        return tauri::async_runtime::spawn_blocking(move || op(&home(), &a))
            .await
            .map_err(err)?;
    }
    if matches!(
        a["action"].as_str(),
        Some("getRoot" | "chooseRoot" | "defaultRoot")
    ) {
        return tauri::async_runtime::spawn_blocking(move || {
            root::setup(a["action"].as_str().unwrap())
        })
        .await
        .map_err(err)?;
    }
    if a["action"] == "createTask" {
        return tauri::async_runtime::spawn_blocking(move || {
            create_task(root::load()?, a["name"].as_str().unwrap_or("")).map(|dir| json!(dir))
        })
        .await
        .map_err(err)?;
    }
    if a["action"] == "scan" {
        let tasks = tauri::async_runtime::spawn_blocking(|| scan(root::load()?))
            .await
            .map_err(err)??;
        let mut allowed = HashSet::new();
        for t in tasks.as_array().unwrap() {
            for r in t["repos"].as_array().unwrap() {
                allowed.insert(PathBuf::from(r["dir"].as_str().unwrap()));
            }
        }
        *workspace.0.lock().unwrap() = allowed;
        return Ok(tasks);
    }
    let dir = PathBuf::from(a["dir"].as_str().unwrap_or(""));
    if matches!(
        a["action"].as_str(),
        Some("previewTaskRemoval" | "removeTask")
    ) {
        return tauri::async_runtime::spawn_blocking(move || {
            let expected = if a["action"] == "removeTask" {
                Some(
                    serde_json::from_str(a["plan"].as_str().ok_or("삭제 확인 필요")?)
                        .map_err(err)?,
                )
            } else {
                None
            };
            remove::task(root::load()?, &dir, expected.as_ref(), restore::trash)
        })
        .await
        .map_err(err)?;
    }
    let is_task = task_folder(&dir)
        && (matches!(
            a["action"].as_str(),
            Some("finder" | "chatThreads" | "chat")
        ) || (a["file"] == "TASK.md" && matches!(a["action"].as_str(), Some("read" | "save"))));
    if (!is_task && !workspace.0.lock().unwrap().contains(&dir))
        || dir.canonicalize().ok().as_ref() != Some(&dir)
    {
        return Err("업무 폴더를 다시 확인하세요".into());
    }
    if matches!(
        a["action"].as_str(),
        Some("previewRemove" | "removeWorktree")
    ) {
        return tauri::async_runtime::spawn_blocking(move || {
            let expected = if a["action"] == "removeWorktree" {
                Some(a["plan"].as_str().ok_or("확인 필요")?)
            } else {
                None
            };
            remove::worktree(root::load()?, &dir, expected)
        })
        .await
        .map_err(err)?;
    }
    tauri::async_runtime::spawn_blocking(move || op(&dir, &a))
        .await
        .map_err(err)?
}
mod activity;
mod develop;
mod insights;
mod notifications;
mod remove;
mod restore;
mod shell;
fn main() {
    notifications::install();
    tauri::Builder::default()
        .setup(|app| {
            let _ = notifications::APP.set(app.handle().clone());
            Ok(())
        })
        .manage(Workspace::default())
        .manage(shell::Sessions::default())
        .invoke_handler(tauri::generate_handler![
            request,
            shell::start,
            shell::live_thread,
            shell::input,
            shell::attachment_input,
            shell::resize,
            shell::memory_pressure,
            shell::processes
        ])
        .build(tauri::generate_context!())
        .expect("Workbench")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                shell::cleanup(app)
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn create_task_without_repository() {
        let base = std::env::temp_dir().join(format!("wb-folder-{}", std::process::id()));
        for invalid in ["", "..", "../escape", "a/b", "a\\b", "a\nb"] {
            assert!(create_task(&base, invalid).is_err());
        }
        let dir = create_task(&base, "새 업무").unwrap();
        let tasks = scan(&base).unwrap();
        assert_eq!(tasks[0]["title"], "새 업무");
        assert_eq!(tasks[0]["repos"], json!([]));
        fs::write(dir.join("TASK.md"), "기존 내용").unwrap();
        assert!(create_task(&base, "새 업무").is_err());
        assert_eq!(read(&dir.join("TASK.md")).unwrap(), "기존 내용");
        fs::remove_dir_all(base).unwrap();
    }
    #[test]
    fn linked_task_pr() {
        let links = task_links(
            "[PR](https://github.com/a/web/pull/38) https://github.com/a/mobile/pull/230/files",
        );
        assert_eq!(task_pr(&links, "A/Web"), Some(38));
        assert_eq!(task_pr(&links, "a/mobile"), Some(230));
        assert_eq!(task_pr(&links, "b/web"), None);
        assert_eq!(task_pr(&(links + " a/web/39"), "a/web"), None);
        let mut data = json!({"pullRequests":{"nodes":[{"state":"MERGED","number":1}]},"taskPR":{"state":"OPEN","number":38,"isDraft":true}});
        assert_eq!(select_pr(&data).unwrap()["number"], 38);
        data["pullRequests"]["nodes"][0]["state"] = json!("OPEN");
        assert_eq!(select_pr(&data).unwrap()["number"], 1);
        data["pullRequests"]["nodes"] = json!([]);
        data["taskPR"]["state"] = json!("CLOSED");
        assert!(select_pr(&data).unwrap().is_null());
    }
    #[test]
    fn task_git_and_safe_writes() {
        let base = std::env::temp_dir().join(format!("wb-test-{}", std::process::id()));
        fs::create_dir(&base).unwrap();
        let t = base.join("sample");
        let repo = t.join("repo");
        fs::create_dir_all(&repo).unwrap();
        let repo = repo.canonicalize().unwrap();
        let d = &repo;
        fs::write(t.join("TASK.md"), "# 테스트").unwrap();
        assert!(op(d, &json!({"action":"finder","file":"../TASK.md"})).is_err());
        fs::write(
            t.join("sample.code-workspace"),
            r#"{"folders":[{"name":"Astro","path":"repo"}]}"#,
        )
        .unwrap();
        git(d, &["init", "-b", "feature"]).unwrap();
        for (k, v) in [
            ("user.name", "Workbench Test"),
            ("user.email", "local@example.invalid"),
            ("commit.gpgsign", "false"),
            ("core.hooksPath", "/dev/null"),
        ] {
            git(d, &["config", k, v]).unwrap();
        }
        let tasks = scan(&base.canonicalize().unwrap()).unwrap();
        assert_eq!(tasks[0]["repos"][0]["name"], "Astro");
        assert_eq!(tasks[0]["repos"].as_array().unwrap().len(), 1);
        let f = "file name.ts";
        fs::write(d.join(f), "one").unwrap();
        let act = |action: &str| {
            op(
                d,
                &json!({"action":action,"branch":"feature","file":f,"text":"initial"}),
            )
        };
        assert_eq!(act("stats").unwrap()["work"][f], json!([1, 0]));
        act("add").unwrap();
        act("commit").unwrap();
        git(d, &["branch", "review-base"]).unwrap();
        let files = || op(d, &json!({"action":"commitFiles","base":"HEAD"})).unwrap();
        let content = |base: &Value| op(d, &json!({"action":"content","base":base})).unwrap();
        assert_eq!(
            insights::blame(d, f, "", "1").unwrap()["author"],
            "Workbench Test"
        );
        assert!(act("log").unwrap().as_str().unwrap().starts_with("\t"));
        let root = files();
        assert_eq!(root[0]["file"], f);
        assert_eq!(content(&root[0]["old"]), "");
        assert_eq!(content(&root[0]["new"]), "one");
        let save = json!({"action":"save","before":"one","file":f,"text":"two"});
        op(d, &save).unwrap();
        act("add").unwrap();
        fs::write(d.join(f), "three").unwrap();
        assert!(op(d, &save).is_err());
        assert_eq!(read(&d.join(f)).unwrap(), "three");
        assert_eq!(act("blob").unwrap(), "two");
        let stats = act("stats").unwrap();
        assert_eq!(stats["work"][f], json!([1, 1]));
        assert_eq!(stats["staged"][f], json!([1, 1]));
        assert_eq!(stats["net"][f], json!([1, 1]));
        let changes = act("status").unwrap()["changes"].clone();
        assert_eq!(changes[0]["file"], f);
        assert_eq!(changes[0]["kind"], "staged");
        assert_eq!(changes[1]["kind"], "work");
        fs::write(d.join(f), "three more").unwrap();
        let updated = act("status").unwrap();
        assert_ne!(changes[1]["stamp"], updated["changes"][1]["stamp"]);
        assert_eq!(changes[0]["stamp"], updated["changes"][0]["stamp"]);
        fs::write(d.join(f), "three").unwrap();
        act("unstage").unwrap();
        assert_eq!(act("blob").unwrap(), "one");
        assert!(file(d, "../TASK.md").is_err());
        fs::write(d.join("image.bin"), [0, 1, 2]).unwrap();
        git(d, &["add", "-A"]).unwrap();
        act("commit").unwrap();
        let range = op(
            d,
            &json!({"action":"range","base":"@branch","prBase":"review-base"}),
        )
        .unwrap();
        let stats = insights::stats(d, "review-base", "HEAD").unwrap();
        assert_eq!(stats["branch"][f], json!([1, 1]));
        assert_eq!(stats["branch"]["image.bin"], json!([null, null]));
        let image = insights::image(
            d,
            "image.png",
            git(d, &["rev-parse", "HEAD:image.bin"]).unwrap().trim(),
            "content",
        )
        .unwrap();
        assert_eq!(image, "data:image/png;base64,AAEC");
        assert!(insights::image(d, "../image.png", "", "disk").is_err());
        let raw = range["files"].as_str().unwrap();
        assert!(raw.contains(" M\0file name.ts\0"));
        assert!(raw.ends_with(" A\0image.bin\0"));
        assert_eq!(range["end"], rev(d, "HEAD").unwrap());
        git(d, &["branch", "child", "review-base"]).unwrap();
        git(d, &["switch", "child"]).unwrap();
        assert_eq!(
            comparison_base(d, "").unwrap(),
            ("review-base".into(), "브랜치 생성 기준")
        );
        assert_eq!(
            comparison_base(d, "feature").unwrap(),
            ("feature".into(), "PR 대상")
        );
        git(d, &["switch", "feature"]).unwrap();
        let modified = files();
        assert_eq!(modified[0]["del"], "1");
        assert_eq!(modified[1]["add"], "-");
        assert_eq!(content(&modified[0]["old"]), "one");
        assert_eq!(content(&modified[0]["new"]), "three");
        git(d, &["switch", "-c", "develop"]).unwrap();
        assert!(act("add").is_err());
        assert!(op(d, &json!({"action":"push","branch":"develop"}))
            .unwrap_err()
            .contains("보호"));
        fs::remove_dir_all(base).unwrap();
    }
}
