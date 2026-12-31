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

fn prepare_images(images: Vec<String>) -> Result<(Vec<Attachment>, String)> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    use std::os::unix::fs::OpenOptionsExt;
    if images.len() > 6 {
        return Err("이미지는 6장까지 첨부할 수 있습니다.".into());
    }
    let mut files = Vec::new();
    let mut paste = String::new();
    let mut remaining = 20 * 1024 * 1024;
    for data in images {
        let (header, body) = data.split_once(',').ok_or("이미지 형식 오류")?;
        if body.len() > 14_000_000 {
            return Err("이미지 용량 초과".into());
        }
        let bytes = STANDARD.decode(body).map_err(err)?;
        if bytes.len() > 10 * 1024 * 1024 || bytes.len() > remaining {
            return Err("이미지 용량 초과".into());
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
            _ => return Err("지원하지 않는 이미지 형식입니다.".into()),
        };
        let nonce = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(err)?
            .as_nanos();
        let path =
            std::env::temp_dir().join(format!("workbench-{}-{nonce}.{ext}", std::process::id()));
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
        paste.push_str(&format!("\x1b[200~{path}\x1b[201~"));
    }
    Ok((files, paste))
}
pub fn cleanup(app: &tauri::AppHandle) {
    if let Ok(mut sessions) = app.state::<Sessions>().0.lock() {
        sessions.clear();
    }
}
#[test]
fn image_input_files() {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let png = include_bytes!("../icons/icon.png");
    let data = format!("data:image/png;base64,{}", STANDARD.encode(png));
    assert!(prepare_images(vec![data.clone(); 7]).is_err());
    assert!(prepare_images(vec!["data:image/png;base64,YQ==".into()]).is_err());
    let (images, text) = prepare_images(vec![data.clone(), data]).unwrap();
    assert_eq!(text.matches("\x1b[200~").count(), 2);
    assert!(!text.contains('\r'));
    let path = images[0].0.clone();
    assert_eq!(fs::read(&path).unwrap(), png);
    drop(images);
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
        let mut cli = CommandBuilder::new(home().join(".local/bin/codex"));
        cli.cwd(&dir);
        cli.env("TERM", "xterm-256color");
        cli.env(
            "PATH",
            format!(
                "{}:/opt/homebrew/bin:/usr/local/bin:{}",
                home().join(".local/bin").display(),
                std::env::var("PATH").unwrap_or_default()
            ),
        );
        cli.args([
            "--sandbox",
            "workspace-write",
            "--ask-for-approval",
            "on-request",
            "--cd",
        ]);
        cli.arg(&dir);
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
pub async fn image_input(
    sessions: State<'_, Sessions>,
    id: u32,
    text: String,
    images: Vec<String>,
) -> Result<()> {
    let (files, mut paste) = tauri::async_runtime::spawn_blocking(move || prepare_images(images))
        .await
        .map_err(err)??;
    let mut pool = sessions.0.lock().unwrap();
    let session = pool.get_mut(&id).ok_or("세션 종료")?;
    let attached = session
        .attachments
        .as_mut()
        .ok_or("Codex 대화에서만 이미지를 첨부할 수 있습니다.")?;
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
