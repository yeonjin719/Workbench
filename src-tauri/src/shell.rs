use super::*;
use tauri::Manager;
struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    pid: u32,
    attachments: Option<Vec<Attachment>>,
}

struct Attachment(PathBuf);
impl Drop for Attachment {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

fn prepare_attachments(attachments: Vec<(String, String)>) -> Result<(Vec<Attachment>, String)> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    use std::os::unix::fs::OpenOptionsExt;
    if attachments.len() > 6 {
        return Err("파일은 6개까지 첨부할 수 있습니다.".into());
    }
    let mut files = Vec::new();
    let mut paste = String::new();
    let mut remaining = 20 * 1024 * 1024;
    let mut paths = Vec::new();
    for (name, data) in attachments {
        let (header, body) = data.split_once(',').ok_or("파일 형식 오류")?;
        if body.len() > 14_000_000 {
            return Err("파일 용량 초과".into());
        }
        let bytes = STANDARD.decode(body).map_err(err)?;
        if bytes.len() > 10 * 1024 * 1024 || bytes.len() > remaining {
            return Err("파일 용량 초과".into());
        }
        remaining -= bytes.len();
        let ext = match header {
            "data:image/png;base64" if bytes.starts_with(b"\x89PNG\r\n\x1a\n") => "png",
            "data:image/jpeg;base64" if bytes.starts_with(b"\xff\xd8\xff") => "jpg",
            "data:image/webp;base64"
                if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") =>
            {
                "webp"
            }
            "data:image/gif;base64"
                if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") =>
            {
                "gif"
            }
            "data:image/png;base64"
            | "data:image/jpeg;base64"
            | "data:image/gif;base64"
            | "data:image/webp;base64" => return Err("이미지 형식을 확인하세요.".into()),
            _ if header.starts_with("data:") && header.ends_with(";base64") => "",
            _ => return Err("파일 형식 오류".into()),
        };
        let nonce = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(err)?
            .as_nanos();
        // Keep paths safe for the terminal and preserve extensions for document readers.
        let suffix = if ext.is_empty() {
            let safe: String = name
                .chars()
                .map(|c| {
                    if c.is_alphanumeric() || "-_.".contains(c) {
                        c
                    } else {
                        '_'
                    }
                })
                .collect();
            if safe.is_empty() || safe.len() > 210 {
                return Err("파일 이름을 짧게 변경해 주세요.".into());
            }
            format!("-{safe}")
        } else {
            format!(".{ext}")
        };
        let path =
            std::env::temp_dir().join(format!("workbench-{}-{nonce}{suffix}", std::process::id()));
        let mut out = fs::File::options()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(&path)
            .map_err(err)?;
        files.push(Attachment(path.clone()));
        out.write_all(&bytes).map_err(err)?;
        let path = path
            .to_str()
            .filter(|p| !p.chars().any(char::is_control))
            .ok_or("임시 경로 오류")?;
        if ext.is_empty() {
            paths.push(path.to_owned());
        } else {
            paste.push_str(&format!("\x1b[200~{path}\x1b[201~"));
        }
    }
    if !paths.is_empty() {
        paste.push_str(&format!(
            "\x1b[200~첨부 파일 (읽기용 임시 사본)\r{}\r\x1b[201~",
            paths.join("\r")
        ));
    }
    Ok((files, paste))
}
pub fn cleanup(app: &tauri::AppHandle) {
    if let Ok(mut sessions) = app.state::<Sessions>().0.lock() {
        sessions.clear();
    }
}
#[test]
fn attachment_input_files() {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let png = include_bytes!("../icons/icon.png");
    let data = (
        "image.png".into(),
        format!("data:image/png;base64,{}", STANDARD.encode(png)),
    );
    assert!(prepare_attachments(vec![data.clone(); 7]).is_err());
    assert!(prepare_attachments(vec![(
        "fake.png".into(),
        "data:image/png;base64,YQ==".into()
    )])
    .is_err());
    let (images, text) = prepare_attachments(vec![data.clone(), data]).unwrap();
    assert_eq!(text.matches("\x1b[200~").count(), 2);
    assert!(!text.contains('\r'));
    let path = images[0].0.clone();
    assert_eq!(fs::read(&path).unwrap(), png);
    drop(images);
    assert!(!path.exists());
}
#[test]
fn mixed_attachments() {
    use std::os::unix::fs::PermissionsExt;
    let doc = (
        "경로/보고서 1\u{1b}[201~.pdf".into(),
        "data:application/pdf;base64,JVBERg==".into(),
    );
    let image = ("demo.gif".into(), "data:image/gif;base64,R0lGODlh".into());
    let (files, paste) = prepare_attachments(vec![doc, image]).unwrap();
    let path = files[0].0.clone();
    assert_eq!(fs::read(&path).unwrap(), b"%PDF");
    assert_eq!(path.metadata().unwrap().permissions().mode() & 0o777, 0o600);
    assert_eq!(path.parent(), Some(std::env::temp_dir().as_path()));
    assert!(paste.contains(path.to_str().unwrap()) && paste.contains(".pdf"));
    assert_eq!(paste.matches("\x1b[201~").count(), 2);
    assert!(paste.ends_with("\x1b[201~"));
    drop(files);
    assert!(!path.exists());
}
#[derive(Default)]
pub struct Sessions(Mutex<HashMap<u32, Session>>);
fn size(rows: u16, cols: u16) -> PtySize {
    PtySize {
        rows,
        cols,
        pixel_height: 0,
        pixel_width: 0,
    }
}

fn codex_command(dir: &Path, inherited: &std::ffi::OsStr) -> Result<CommandBuilder> {
    let mut paths = vec![
        home().join(".local/bin"),
        PathBuf::from("/opt/homebrew/bin"),
        PathBuf::from("/usr/local/bin"),
    ];
    paths.extend(std::env::split_paths(inherited).filter(|p| p.is_absolute()));

    // Finder doesn't inherit the login shell's PATH for versioned Homebrew Node.
    for opt in ["/opt/homebrew/opt", "/usr/local/opt"] {
        let Ok(entries) = fs::read_dir(opt) else { continue };
        let mut nodes = Vec::new();
        for entry in entries.flatten() {
            let name = entry.file_name();
            let Some(version) = name.to_str().and_then(|s| s.strip_prefix("node@"))
                .and_then(|v| v.parse::<u32>().ok()) else { continue };
            let bin = entry.path().join("bin");
            if bin.join("node").is_file() {
                nodes.push((version, bin));
            }
        }
        nodes.sort_unstable_by_key(|(version, _)| std::cmp::Reverse(*version));
        paths.extend(nodes.into_iter().map(|(_, bin)| bin));
    }

    if !paths.iter().any(|p| p.join("codex").is_file()) {
        return Err("Codex CLI를 찾을 수 없습니다. 설치 위치와 PATH를 확인하세요.".into());
    }
    let mut cli = CommandBuilder::new("codex");
    cli.cwd(dir);
    cli.env("TERM", "xterm-256color");
    cli.env("PATH", std::env::join_paths(paths).map_err(err)?);
    cli.args(["--sandbox", "workspace-write", "--ask-for-approval", "on-request", "--cd"]);
    cli.arg(dir);
    Ok(cli)
}

#[test]
#[ignore = "requires a locally installed Codex CLI"]
fn codex_from_finder_path() {
    let mut cmd = codex_command(&home(), std::ffi::OsStr::new("/usr/bin:/bin:/usr/sbin:/sbin")).unwrap();
    cmd.arg("--version");
    let pair = portable_pty::native_pty_system().openpty(size(24, 90)).unwrap();
    let mut reader = pair.master.try_clone_reader().unwrap();
    let mut child = pair.slave.spawn_command(cmd).unwrap();
    drop(pair.slave);
    let mut output = String::new();
    reader.read_to_string(&mut output).unwrap();
    assert!(child.wait().unwrap().success(), "{output}");
    assert!(output.contains("codex-cli"), "{output}");
    println!("{output}");
}

#[tauri::command]
pub fn start(
    app: tauri::AppHandle,
    workspace: State<Workspace>,
    sessions: State<Sessions>,
    id: u32,
    dir: PathBuf,
    job: String,
    node: String,
    conversation: Option<String>,
) -> Result<u32> {
    let folder_session = (job == "codex" || job.is_empty()) && task_folder(&dir);
    if (!folder_session && !workspace.0.lock().unwrap().contains(&dir))
        || dir.canonicalize().ok().as_ref() != Some(&dir)
    {
        return Err("경로가 변경되었습니다".into());
    }
    let cmd = if job == "codex" {
        let mut cli = codex_command(&dir, &std::env::var_os("PATH").unwrap_or_default())?;
        if let Some(id) = conversation.filter(|s| !s.is_empty()) {
            activity::transcript(&dir, &id)?;
            cli.args(["resume", &id]);
        }
        cli
    } else {
        let mut cmd = CommandBuilder::new("/bin/zsh");
        cmd.cwd(&dir);
        cmd.env("TERM", "xterm-256color");
        cmd.arg(if job.is_empty() { "-l" } else { "-il" });
        if !node.is_empty() {
            if !node
                .chars()
                .all(|c| c.is_ascii_digit() || c == '.' || c == 'v')
            {
                return Err("Node 버전 번호를 확인하세요".into());
            }
            let bin = home()
                .join(".nvm/versions/node")
                .join(format!("v{}", node.trim_start_matches('v')))
                .join("bin");
            if !bin.join("node").is_file() {
                return Err(format!("nvm에 {node} 버전이 없습니다"));
            }
            cmd.env("WORKBENCH_NODE", bin);
        }
        let script = match job.as_str() {
            "" => "exec /bin/zsh -i",
            "stage" => "exec /usr/bin/git add -p",
            "ci" => "exec npm ci",
            "install" => "exec npm install",
            "dev" => "exec npm run dev",
            _ => return Err("명령 확인 필요".into()),
        };
        cmd.arg("-c");
        cmd.arg(format!("export PATH=/opt/homebrew/bin:/usr/local/bin:$PATH; if [[ -n $WORKBENCH_NODE ]]; then export PATH=$WORKBENCH_NODE:$PATH; export NVM_BIN=$WORKBENCH_NODE; fi; {script}"));
        cmd
    };
    let pair = portable_pty::native_pty_system()
        .openpty(size(24, 90))
        .map_err(err)?;
    let mut reader = pair.master.try_clone_reader().map_err(err)?;
    let writer = pair.master.take_writer().map_err(err)?;
    let mut child = pair.slave.spawn_command(cmd).map_err(err)?;
    let pid = child.process_id().unwrap_or_default();
    sessions.0.lock().unwrap().insert(
        id,
        Session {
            master: pair.master,
            writer,
            pid,
            attachments: (job == "codex").then(Vec::new),
        },
    );
    thread::spawn(move || {
        let mut buf = [0u8; 8192];
        while let Ok(n) = reader.read(&mut buf) {
            if n == 0 || app.emit("output", (id, &buf[..n])).is_err() {
                break;
            }
        }
        let code = child.wait().map(|r| r.exit_code()).unwrap_or(1);
        app.state::<Sessions>().0.lock().unwrap().remove(&id);
        let _ = app.emit("ended", (id, code));
    });
    Ok(pid)
}
// A new CLI only gets a persistent thread ID after it opens a rollout.
// Match the actual file descriptor, never guess from a shared cwd or timestamp.
#[tauri::command]
pub async fn live_thread(sessions: State<'_, Sessions>, id: u32) -> Result<Option<String>> {
    let pid = sessions
        .0
        .lock()
        .unwrap()
        .get(&id)
        .filter(|s| s.attachments.is_some() && s.pid != 0)
        .map(|s| s.pid);
    let Some(pid) = pid else { return Ok(None) };
    tauri::async_runtime::spawn_blocking(move || {
        let paths = run(
            &home(),
            "/usr/sbin/lsof",
            &["-nP", "-p", &pid.to_string(), "-Fn"],
        )?;
        let root = home().join(".codex/sessions");
        let mut ids = paths.lines().filter_map(|line| {
            let path = Path::new(line.strip_prefix('n')?);
            if !path.starts_with(&root) {
                return None;
            }
            let file = path
                .file_name()?
                .to_str()?
                .strip_prefix("rollout-")?
                .strip_suffix(".jsonl")?;
            let id = file.get(file.len().checked_sub(36)?..)?;
            activity::validate_id(id).ok()?;
            Some(id.to_owned())
        });
        let first = ids.next();
        Ok(first.filter(|id| ids.all(|other| other == *id)))
    })
    .await
    .map_err(err)?
}
#[tauri::command]
pub fn input(sessions: State<Sessions>, id: u32, text: String) -> Result<()> {
    sessions
        .0
        .lock()
        .unwrap()
        .get_mut(&id)
        .ok_or("세션 종료")?
        .writer
        .write_all(text.as_bytes())
        .map_err(err)
}

#[tauri::command]
pub async fn attachment_input(
    sessions: State<'_, Sessions>,
    id: u32,
    text: String,
    attachments: Vec<(String, String)>,
) -> Result<()> {
    let (files, mut paste) =
        tauri::async_runtime::spawn_blocking(move || prepare_attachments(attachments))
            .await
            .map_err(err)??;
    let mut pool = sessions.0.lock().unwrap();
    let session = pool.get_mut(&id).ok_or("세션 종료")?;
    let attached = session
        .attachments
        .as_mut()
        .ok_or("Codex 대화에서만 파일을 첨부할 수 있습니다.")?;
    paste.push_str(&text);
    session.writer.write_all(paste.as_bytes()).map_err(err)?;
    attached.extend(files);
    Ok(())
}
#[tauri::command]
pub fn resize(sessions: State<Sessions>, id: u32, rows: u16, cols: u16) -> Result<()> {
    if let Some(s) = sessions.0.lock().unwrap().get(&id) {
        s.master.resize(size(rows, cols)).map_err(err)?
    }
    Ok(())
}
#[tauri::command]
pub async fn processes(sessions: State<'_, Sessions>) -> Result<Value> {
    let roots: Vec<_> = sessions
        .0
        .lock()
        .unwrap()
        .iter()
        .map(|(id, s)| (*id, s.pid))
        .collect();
    tauri::async_runtime::spawn_blocking(move||{
 let ps=run(&home(),"/bin/ps",&["-axo","pid=,ppid=,rss=,comm="])?;
 let ports=run(&home(),"/usr/sbin/lsof",&["-nP","-iTCP","-sTCP:LISTEN","-Fpn"]).unwrap_or_default();
 let mut listeners=HashMap::new();let mut pid="";
 for line in ports.lines(){if let Some(p)=line.strip_prefix('p'){pid=p}else if let Some(addr)=line.strip_prefix('n'){listeners.entry(pid).or_insert_with(Vec::new).push(addr);}}
 let rows:Vec<_>=ps.lines().map(|l|l.split_whitespace().collect::<Vec<_>>()).filter(|p|p.len()>=4).collect();
 let mut list=vec![];
 for (id,root) in roots{
 let mut ids=HashSet::from([root.to_string()]);
 loop{let n=ids.len();for p in &rows{if ids.contains(p[1]){ids.insert(p[0].into());}}if ids.len()==n{break}}
 for p in &rows{if ids.contains(p[0]){list.push(json!({"id":id,"pid":p[0],"rss":p[2],"name":p[3].rsplit('/').next(),"port":listeners.get(p[0]).map(|v|v.join(", ")).unwrap_or_default()}))}}
 }
 Ok(json!({"list":list,"pressure":memory_pressure()}))
 }).await.map_err(err)?
}

#[tauri::command]
pub fn memory_pressure() -> i32 {
    let mut pressure: i32 = 0;
    let mut len = std::mem::size_of::<i32>();
    unsafe {
        libc::sysctlbyname(
            c"kern.memorystatus_vm_pressure_level".as_ptr(),
            (&mut pressure as *mut i32).cast(),
            &mut len,
            std::ptr::null_mut(),
            0,
        );
    }
    pressure
}
