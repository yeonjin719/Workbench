use super::*;
use std::io::{Seek, SeekFrom};
use std::time::UNIX_EPOCH;

fn latest(bytes: &[u8]) -> Value {
    let mut answered = HashSet::new();
    for line in bytes.rsplit(|b| *b == b'\n') {
        if !line.windows(9).any(|s| s == b"event_msg")
            && !line.windows(13).any(|s| s == b"function_call")
        {
            continue;
        }
        let Ok(event) = serde_json::from_slice::<Value>(line) else {
            continue;
        };
        let p = &event["payload"];
        if event["type"] == "response_item" {
            if p["type"] == "function_call_output" {
                if let Some(id) = p["call_id"].as_str() {
                    answered.insert(id.to_owned());
                }
            }
            if p["type"] == "function_call"
                && (p["name"] == "request_user_input_async"
                    || (p["name"] == "request_user_input"
                        && !answered.contains(p["call_id"].as_str().unwrap_or(""))))
            {
                return json!({"state":"waiting","at":event["timestamp"]});
            }
            continue;
        }
        if event["type"] != "event_msg" {
            continue;
        }
        let state = match p["type"].as_str() {
            Some("item_completed") if p["item"]["type"] == "UserMessage" => "running",
            Some("task_started" | "user_message") => "running",
            Some("task_complete") => "done",
            Some("turn_aborted") => "stopped",
            Some("error") => "error",
            Some(
                "request_user_input" | "exec_approval_request" | "apply_patch_approval_request",
            ) => "waiting",
            Some(
                "request_user_input_response"
                | "exec_approval_response"
                | "apply_patch_approval_response"
                | "exec_command_begin"
                | "patch_apply_begin",
            ) => "running",
            _ => continue,
        };
        return json!({"state":state,"turn":p["turn_id"],"at":event["timestamp"]});
    }
    json!({"state":"unknown"})
}

// Only keep status metadata. Never return conversation text or rollout paths.
pub fn recent() -> Result<Value> {
    static CACHE: Mutex<Vec<Value>> = Mutex::new(Vec::new());
    let dir = home().join(".codex");
    let sessions = dir.join("sessions").canonicalize().map_err(err)?;
    // A waiting session can fall out of the recent list before it is answered.
    let pinned = CACHE
        .lock()
        .unwrap()
        .iter()
        .filter(|row| row["state"] == "waiting")
        .filter_map(|row| row["id"].as_str())
        .filter(|id| validate_id(id).is_ok())
        .map(|id| format!("'{id}'"))
        .collect::<Vec<_>>()
        .join(",");
    let query=format!("WITH visible AS (SELECT id,cwd,substr(coalesce(name,title),1,72) AS name,rollout_path,updated_at FROM threads WHERE archived=0 AND agent_role IS NULL)
        SELECT * FROM visible WHERE id IN (SELECT id FROM visible ORDER BY updated_at DESC LIMIT 20) OR id IN ({pinned}) ORDER BY updated_at DESC");
    let data = run(
        &dir,
        "/usr/bin/sqlite3",
        &["-readonly", "-json", "state_5.sqlite", &query],
    )?;
    if data.trim().is_empty() {
        return Ok(json!([]));
    }
    let items: Vec<Value> = serde_json::from_str(&data).map_err(err)?;
    let mut cache = CACHE.lock().unwrap();
    let mut rows = vec![];
    for item in items {
        let Some(path) = item["rollout_path"].as_str() else {
            continue;
        };
        let Ok(path) = Path::new(path).canonicalize() else {
            continue;
        };
        if !path.starts_with(&sessions) || path.extension().is_none_or(|e| e != "jsonl") {
            continue;
        }
        let Ok(mut file) = fs::File::open(path) else {
            continue;
        };
        let m = file.metadata().map_err(err)?;
        if !m.is_file() {
            continue;
        }
        let modified = m
            .modified()
            .map_err(err)?
            .duration_since(UNIX_EPOCH)
            .map_err(err)?;
        let stamp = json!(modified.as_millis());
        if let Some(row) = cache
            .iter()
            .find(|r| r["id"] == item["id"] && r["stamp"] == stamp)
        {
            rows.push(row.clone());
            continue;
        }
        let mut bytes = vec![];
        file.seek(SeekFrom::Start(m.len().saturating_sub(1_048_576)))
            .map_err(err)?;
        file.take(1_048_576).read_to_end(&mut bytes).map_err(err)?;
        let mut row = latest(&bytes);
        row["id"] = item["id"].clone();
        row["cwd"] = item["cwd"].clone();
        row["name"] = item["name"].clone();
        row["stamp"] = stamp;
        rows.push(row);
    }
    *cache = rows.clone();
    Ok(Value::Array(rows))
}
#[test]
fn waiting_for_answer() {
    let question = r#"{"type":"response_item","payload":{"type":"function_call","name":"request_user_input_async","call_id":"a"}}
{"type":"response_item","payload":{"type":"function_call_output","call_id":"a","output":"accepted"}}"#;
    assert_eq!(latest(question.as_bytes())["state"], "waiting");
    let answer =
        r#"{"type":"event_msg","payload":{"type":"item_completed","item":{"type":"UserMessage"}}}"#;
    assert_eq!(
        latest(format!("{question}\n{answer}").as_bytes())["state"],
        "running"
    );
    assert_ne!(
        latest(question.replace("_async", "").as_bytes())["state"],
        "waiting"
    );
    assert_eq!(
        latest(br#"{"type":"event_msg","payload":{"type":"exec_approval_request"}}"#)["state"],
        "waiting"
    );
}

#[test]
fn events_only() {
    let status=latest(br#"{"type":"event_msg","payload":{"type":"task_started"}}
{"type":"event_msg","payload":{"type":"task_complete","turn_id":"abc","last_agent_message":"private"}}
{"type":"event_msg""#);
    assert_eq!(status["state"], "done");
    assert!(!status.to_string().contains("private"));
}

pub fn validate_id(id: &str) -> Result<()> {
    if id.len() != 36
        || !id.bytes().enumerate().all(|(i, b)| {
            if matches!(i, 8 | 13 | 18 | 23) {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        })
    {
        return Err("Codex 대화 ID 오류".into());
    }
    Ok(())
}
pub fn target(id: &str) -> Result<Value> {
    validate_id(id)?;
    let query = format!("SELECT id,cwd,substr(coalesce(name,title),1,72) as name FROM threads WHERE archived=0 AND agent_role IS NULL AND id='{id}'");
    let data = run(
        &home().join(".codex"),
        "/usr/bin/sqlite3",
        &["-readonly", "-json", "state_5.sqlite", &query],
    )?;
    let rows: Vec<Value> = serde_json::from_str(&data).unwrap_or_default();
    rows.into_iter()
        .next()
        .ok_or_else(|| "알림에 연결된 대화를 찾을 수 없습니다.".into())
}

fn conversations(d: &Path, id: &str) -> Result<Vec<Value>> {
    let cwd = d.to_str().ok_or("작업 폴더 경로 오류")?.replace('\'', "''");
    if !id.is_empty() {
        validate_id(id)?;
    }
    let filter = if id.is_empty() {
        String::new()
    } else {
        format!("AND id='{id}'")
    };
    let query=format!("SELECT id,substr(coalesce(name,title),1,96) AS title,updated_at,rollout_path FROM threads
        WHERE archived=0 AND agent_role IS NULL AND cwd='{cwd}' {filter} ORDER BY updated_at DESC LIMIT 60");
    let data = run(
        &home().join(".codex"),
        "/usr/bin/sqlite3",
        &["-readonly", "-json", "state_5.sqlite", &query],
    )?;
    if data.trim().is_empty() {
        return Ok(vec![]);
    }
    serde_json::from_str(&data).map_err(err)
}

pub fn threads(d: &Path) -> Result<Value> {
    let rows = conversations(d, "")?;
    Ok(Value::Array(
        rows.iter()
            .map(|r| json!({"id":r["id"],"title":r["title"],"updated":r["updated_at"]}))
            .collect(),
    ))
}
pub fn transcript(d: &Path, id: &str) -> Result<PathBuf> {
    if id.is_empty() {
        return Err("대화를 선택하세요".into());
    }
    let rows = conversations(d, id)?;
    let path = rows
        .first()
        .and_then(|r| r["rollout_path"].as_str())
        .ok_or("이 작업 폴더의 대화가 아닙니다")?;
    let path = Path::new(path).canonicalize().map_err(err)?;
    if !path.starts_with(home().join(".codex/sessions").canonicalize().map_err(err)?)
        || path.extension().is_none_or(|e| e != "jsonl")
        || !path.is_file()
    {
        return Err("로컬 대화 경로 오류".into());
    }
    Ok(path)
}

fn chat_messages(bytes: &[u8]) -> Vec<Value> {
    let mut messages = vec![];
    for line in bytes.rsplit(|b| *b == b'\n') {
        let Ok(row) = serde_json::from_slice::<Value>(line) else {
            continue;
        };
        if row["type"] != "event_msg" {
            continue;
        }
        let p = &row["payload"];
        let item = &p["item"];
        let (role, text) = match p["type"].as_str() {
            Some("item_completed") => {
                let role = match item["type"].as_str() {
                    Some("UserMessage") => "user",
                    Some("AgentMessage") => "assistant",
                    _ => continue,
                };
                let text = item["content"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter(|part| matches!(part["type"].as_str(), Some("text" | "Text")))
                    .filter_map(|part| part["text"].as_str())
                    .collect::<Vec<_>>()
                    .join("\n");
                (role, text)
            }
            Some("user_message") => (
                "user",
                p["message"].as_str().unwrap_or_default().to_string(),
            ),
            Some("agent_message") => (
                "assistant",
                p["message"].as_str().unwrap_or_default().to_string(),
            ),
            _ => continue,
        };
        if text.is_empty()
            || messages
                .last()
                .is_some_and(|m: &Value| m["role"] == role && m["text"] == text)
        {
            continue;
        }
        messages.push(json!({"role":role,"text":text}));
        if messages.len() == 100 {
            break;
        }
    }
    messages.reverse();
    messages
}

pub fn chat(d: &Path, id: &str, stamp: &str) -> Result<Value> {
    let mut file = fs::File::open(transcript(d, id)?).map_err(err)?;
    let m = file.metadata().map_err(err)?;
    let version = format!(
        "{}-{}",
        m.len(),
        m.modified()
            .map_err(err)?
            .duration_since(UNIX_EPOCH)
            .map_err(err)?
            .as_nanos()
    );
    if stamp == version {
        return Ok(Value::Null);
    }
    let mut bytes = vec![];
    file.seek(SeekFrom::Start(m.len().saturating_sub(4_194_304)))
        .map_err(err)?;
    file.take(4_194_304).read_to_end(&mut bytes).map_err(err)?;
    Ok(json!({"stamp":version,"state":latest(&bytes)["state"],"messages":chat_messages(&bytes)}))
}

#[test]
fn visible_chat_only() {
    let data=br#"{"type":"event_msg","payload":{"type":"item_completed","item":{"type":"UserMessage","content":[{"type":"text","text":"question"}]}}}
{"type":"event_msg","payload":{"type":"item_completed","item":{"type":"Reasoning","content":[{"type":"Text","text":"private"}]}}}
{"type":"event_msg","payload":{"type":"item_completed","item":{"type":"AgentMessage","content":[{"type":"Text","text":"answer"}]}}}
{"type":"event_msg","payload":{"type":"agent_message","message":"answer"}}
{"incomplete""#;
    assert_eq!(
        Value::Array(chat_messages(data)),
        json!([{"role":"user","text":"question"},{"role":"assistant","text":"answer"}])
    );
    assert!(transcript(Path::new("/"), "../bad").is_err());
}
