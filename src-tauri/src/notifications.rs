use super::*;
use std::ffi::{c_char, CStr, CString};
use std::sync::OnceLock;
use tauri::Manager;

extern "C" {
    fn wb_install_notifications();
    fn wb_waiting(json: *const c_char);
    fn wb_notify(identifier: *const c_char, folder: *const c_char);
}
pub static APP: OnceLock<tauri::AppHandle> = OnceLock::new();
static CLICK: Mutex<Option<String>> = Mutex::new(None);

pub fn install() {
    unsafe { wb_install_notifications() }
}
pub fn waiting(data: &str) -> Result<Value> {
    let items: Vec<Value> = serde_json::from_str(data).map_err(err)?;
    if items
        .iter()
        .any(|item| !item["id"].is_string() || !item["label"].is_string())
    {
        return Err("알림 정보 오류".into());
    }
    let json = CString::new(data).map_err(err)?;
    unsafe { wb_waiting(json.as_ptr()) }
    Ok(Value::Null)
}
pub fn send(id: &str, folder: &str) -> Result<Value> {
    let id = CString::new(id).map_err(err)?;
    let folder = CString::new(folder).map_err(err)?;
    unsafe { wb_notify(id.as_ptr(), folder.as_ptr()) }
    Ok(Value::Null)
}

// Keep a launch click until the webview has installed its event listener.
#[no_mangle]
extern "C" fn workbench_notification(id: *const c_char) {
    if id.is_null() {
        if let Some(app) = APP.get() {
            let _ = app.emit("notification-error", ());
        }
        return;
    }
    let id = unsafe { CStr::from_ptr(id) }.to_string_lossy().into_owned();
    if !id.starts_with("waiting:") {
        *CLICK.lock().unwrap() = Some(id.clone());
    }
    if let Some(app) = APP.get() {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        }
        if let Some(key) = id.strip_prefix("waiting:") {
            let _ = app.emit("waiting-click", key);
        } else {
            let _ = app.emit("notification-click", ());
        }
    }
}
pub fn take() -> Result<Value> {
    let Some(id) = CLICK.lock().unwrap().take() else {
        return Ok(Value::Null);
    };
    activity::target(&id)
}
