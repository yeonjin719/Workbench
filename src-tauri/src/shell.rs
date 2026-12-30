use super::*;
use tauri::Manager;
struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    pid: u32,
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
) -> Result<u32> {
    if !workspace.0.lock().unwrap().contains(&dir) || dir.canonicalize().ok().as_ref() != Some(&dir)
    {
        return Err("경로가 변경되었습니다".into());
    }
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
