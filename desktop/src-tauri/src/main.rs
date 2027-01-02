#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;
use tauri::Emitter;
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager,
};

// ---------------------------------------------------------------------------
// Python subprocess management
// ---------------------------------------------------------------------------

const PYTHON_PORT: u16 = 9876;

#[derive(Debug, Clone, Serialize)]
struct BackendStatus {
    running: bool,
    port: u16,
}

struct PythonProcess {
    child: Option<Child>,
    port: u16,
}

impl PythonProcess {
    fn new(port: u16) -> Self {
        Self { child: None, port }
    }

    fn resolve(app: &AppHandle) -> Option<(PathBuf, PathBuf)> {
        let dir = if cfg!(debug_assertions) {
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../backend")
        } else {
            app.path().resource_dir().ok()?.join("backend")
        };
        let script = dir.join("server.py");
        if !script.is_file() {
            return None;
        }
        let python = if cfg!(debug_assertions) {
            [
                "venv/Scripts/python.exe",
                ".venv/Scripts/python.exe",
                "venv/bin/python",
                ".venv/bin/python",
            ]
            .iter()
            .map(|path| dir.join(path))
            .find(|p| p.is_file())
            .unwrap_or_else(|| PathBuf::from("python"))
        } else {
            dir.join("python/python.exe")
        };
        Some((python, script))
    }

    fn start(&mut self, app: &AppHandle) -> bool {
        if self.is_running() {
            return true;
        }
        let Some((python, script)) = Self::resolve(app) else {
            log::error!("Missing backend/server.py");
            return false;
        };
        let mut command = Command::new(python);
        command
            .current_dir(script.parent().unwrap())
            .arg("-B")
            .arg(script)
            .arg("--port")
            .arg(self.port.to_string())
            .stdin(Stdio::null());
        // A GUI release has no console. Never leave unread pipes that can fill up.
        if !cfg!(debug_assertions) {
            command.stdout(Stdio::null()).stderr(Stdio::null());
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000); // CREATE_NO_WINDOW
        }
        match command.spawn() {
            Ok(child) => {
                self.child = Some(child);
                true
            }
            Err(e) => {
                log::error!("Failed to start Python backend: {}", e);
                false
            }
        }
    }

    fn stop(&mut self) {
        if let Some(mut child) = self.child.take() {
            log::info!("Stopping Python backend (pid={})", child.id());
            let _ = child.kill();
            let _ = child.wait();
        }
    }

    fn is_running(&mut self) -> bool {
        if let Some(ref mut child) = self.child {
            match child.try_wait() {
                Ok(Some(_status)) => {
                    // Process exited
                    self.child = None;
                    false
                }
                Ok(None) => true, // still running
                Err(_) => {
                    self.child = None;
                    false
                }
            }
        } else {
            false
        }
    }
}

type SharedPython = Arc<Mutex<PythonProcess>>;

// ---------------------------------------------------------------------------
// Tauri commands
// ---------------------------------------------------------------------------

// Called only when desktop awareness is enabled. Never read window titles,
// document paths, media metadata or screen contents.
#[tauri::command]
async fn desktop_context() -> serde_json::Value {
    #[cfg(target_os = "windows")]
    {
        use windows::Media::Control::{
            GlobalSystemMediaTransportControlsSessionManager as Manager,
            GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
        };
        use windows::Win32::Foundation::CloseHandle;
        use windows::Win32::System::SystemInformation::GetTickCount;
        use windows::Win32::System::Threading::{
            OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_FORMAT,
            PROCESS_QUERY_LIMITED_INFORMATION,
        };
        use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
        use windows::Win32::UI::Shell::{
            SHQueryUserNotificationState, QUNS_BUSY, QUNS_NOT_PRESENT, QUNS_PRESENTATION_MODE,
            QUNS_RUNNING_D3D_FULL_SCREEN,
        };
        use windows::Win32::UI::WindowsAndMessaging::{
            GetForegroundWindow, GetWindowThreadProcessId,
        };
        let mut category = "";
        let quiet;
        let mut idle = 0;
        unsafe {
            quiet = matches!(
                SHQueryUserNotificationState(),
                Ok(QUNS_BUSY
                    | QUNS_PRESENTATION_MODE
                    | QUNS_RUNNING_D3D_FULL_SCREEN
                    | QUNS_NOT_PRESENT)
            );
            let mut last = LASTINPUTINFO {
                cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
                dwTime: 0,
            };
            if GetLastInputInfo(&mut last).as_bool() {
                idle = GetTickCount().wrapping_sub(last.dwTime) / 1000;
            }
            let mut pid = 0;
            GetWindowThreadProcessId(GetForegroundWindow(), Some(&mut pid));
            if let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
                let mut path = [0u16; 1024];
                let mut length = path.len() as u32;
                let result = QueryFullProcessImageNameW(
                    handle,
                    PROCESS_NAME_FORMAT(0),
                    windows::core::PWSTR(path.as_mut_ptr()),
                    &mut length,
                );
                let _ = CloseHandle(handle);
                if result.is_ok() {
                    let name = String::from_utf16_lossy(&path[..length as usize]).to_lowercase();
                    category = match name.rsplit('\\').next().unwrap_or("") {
                        "code.exe"
                        | "devenv.exe"
                        | "cursor.exe"
                        | "windowsterminal.exe"
                        | "idea64.exe" => "code",
                        "winword.exe" | "excel.exe" | "notepad.exe" | "obsidian.exe"
                        | "notion.exe" => "writing",
                        "zoom.exe" | "ms-teams.exe" | "powerpnt.exe" => "meeting",
                        _ => "",
                    };
                }
            }
        }
        let playing = Manager::RequestAsync()
            .and_then(|request| request.get())
            .and_then(|manager| manager.GetCurrentSession())
            .and_then(|session| session.GetPlaybackInfo())
            .and_then(|info| info.PlaybackStatus())
            .is_ok_and(|s| s == Status::Playing);
        serde_json::json!({"quiet":quiet || category=="meeting","idle":idle,"category":category,"playing":playing})
    }
    #[cfg(not(target_os = "windows"))]
    serde_json::json!({})
}

/// Toggle click-through on the native window.
#[tauri::command]
fn set_clickthrough(window: tauri::Window, ignore: bool) {
    let _ = window.set_ignore_cursor_events(ignore);
}

/// Keep the mascot anchored when opening chat near the edge of a display.
#[tauri::command]
fn resize_window(
    window: tauri::Window,
    expanded: bool,
    width: u32,
    height: u32,
) -> Result<(), String> {
    let was_expanded = window
        .state::<AtomicBool>()
        .swap(expanded, Ordering::Relaxed);
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    let mut size = tauri::LogicalSize::new(width, height).to_physical::<u32>(scale);
    let current = window.outer_size().map_err(|e| e.to_string())?;
    let mut pos = window.outer_position().map_err(|e| e.to_string())?;
    pos.x += (current.width as i32 - size.width as i32) / 2;
    pos.y += current.height as i32 - size.height as i32;
    // Remember only the displacement caused by screen-edge clamping.
    // A deliberate drag of the expanded panel should move the character too.
    let adjustment = window.state::<Mutex<(i32, i32)>>();
    let mut delta = adjustment.lock().unwrap();
    if was_expanded && !expanded {
        pos.x -= delta.0;
        pos.y -= delta.1;
        *delta = (0, 0);
    }
    let requested = pos;
    if let Ok(Some(monitor)) = window.current_monitor() {
        let work = monitor.work_area();
        size.width = size.width.min(work.size.width);
        size.height = size.height.min(work.size.height);
        pos.x = pos.x.clamp(
            work.position.x,
            work.position.x + (work.size.width - size.width) as i32,
        );
        pos.y = pos.y.clamp(
            work.position.y,
            work.position.y + (work.size.height - size.height) as i32,
        );
    }
    if expanded && !was_expanded {
        *delta = (pos.x - requested.x, pos.y - requested.y);
    }
    drop(delta);
    if window.is_resizable().ok() != Some(expanded) {
        window.set_resizable(expanded).map_err(|e| e.to_string())?;
    }
    window.set_size(size).map_err(|e| e.to_string())?;
    window.set_position(pos).map_err(|e| e.to_string())
}

/// Minimize the window.
#[tauri::command]
fn minimize_window(window: tauri::Window) {
    let _ = window.minimize();
}

// The companion needs only geometry. Never read titles, process names or pixels.
#[tauri::command]
fn companion_bounds(
    window: tauri::Window,
    perch: bool,
    approach: Option<bool>,
) -> Option<serde_json::Value> {
    let monitor = window.current_monitor().ok()??;
    let work = monitor.work_area();
    let pos = window.outer_position().ok()?;
    let size = window.outer_size().ok()?;
    let mut ledge: Option<[i32; 3]> = None;
    #[cfg(target_os = "windows")]
    if perch {
        use windows::Win32::UI::WindowsAndMessaging::{
            GetForegroundWindow, GetWindowRect, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
        };
        unsafe {
            let hwnd = GetForegroundWindow();
            let mut pid = 0;
            let mut rect = windows::Win32::Foundation::RECT::default();
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pid != 0
                && pid != std::process::id()
                && IsWindowVisible(hwnd).as_bool()
                && !IsIconic(hwnd).as_bool()
                && GetWindowRect(hwnd, &mut rect).is_ok()
            {
                ledge = Some([rect.left, rect.top, rect.right]);
            }
        }
    }
    let cursor = if approach.unwrap_or(false) {
        window.cursor_position().ok().map(|p| [p.x, p.y])
    } else {
        None
    };
    Some(serde_json::json!({
        "cursor": cursor,
        "x": pos.x, "y": pos.y, "w": size.width, "h": size.height,
        "left": work.position.x, "top": work.position.y,
        "width": work.size.width, "height": work.size.height, "ledge": ledge
    }))
}

/// Hide the window (to tray).
#[tauri::command]
fn hide_window(window: tauri::Window) {
    let _ = window.hide();
}

/// Get the backend port number so the renderer can connect via WebSocket.
#[tauri::command]
fn get_backend_port() -> u16 {
    PYTHON_PORT
}

/// Check whether the Python backend process is still alive.
#[tauri::command]
fn get_backend_status(state: tauri::State<'_, SharedPython>) -> BackendStatus {
    let mut proc = state.lock().unwrap();
    BackendStatus {
        running: proc.is_running(),
        port: proc.port,
    }
}

/// Restart the Python backend (kill + re-spawn).
#[tauri::command]
fn restart_backend(state: tauri::State<'_, SharedPython>, app: AppHandle) -> BackendStatus {
    let mut proc = state.lock().unwrap();
    proc.stop();
    // Small delay to let the port be released
    std::thread::sleep(Duration::from_millis(500));
    let ok = proc.start(&app);
    BackendStatus {
        running: ok,
        port: proc.port,
    }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

#[tauri::command]
fn launch_at_login(app: AppHandle, enabled: Option<bool>) -> Result<bool, String> {
    use tauri_plugin_autostart::ManagerExt;
    let launcher = app.autolaunch();
    if let Some(enabled) = enabled {
        if enabled {
            launcher.enable()
        } else {
            launcher.disable()
        }
        .map_err(|err| err.to_string())?;
    }
    launcher.is_enabled().map_err(|err| err.to_string())
}

#[tauri::command]
fn desktop_shortcuts(
    app: AppHandle,
    toggle: String,
    talk: String,
    clipboard: String,
) -> Result<(), String> {
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
    let manager = app.global_shortcut();
    let parse = |value: &str| -> Result<Option<Shortcut>, String> {
        if value.is_empty() {
            return Ok(None);
        }
        if !value.starts_with("Alt+Shift+") && !value.starts_with("Ctrl+Shift+") {
            return Err("Choose a modified shortcut.".into());
        }
        value
            .parse::<Shortcut>()
            .map(Some)
            .map_err(|e| e.to_string())
    };
    let show = parse(&toggle)?;
    let mic = parse(&talk)?;
    let clip = parse(&clipboard)?;
    if (mic.is_some() && mic == show) || (clip.is_some() && (clip == mic || clip == show)) {
        return Err("Choose different shortcuts.".into());
    }
    manager.unregister_all().map_err(|e| e.to_string())?;
    for (key, action) in [(show, "toggle"), (mic, "talk"), (clip, "clipboard")] {
        if let Some(shortcut) = key {
            manager
                .on_shortcut(shortcut, move |app, _, event| {
                    let pressed = event.state == ShortcutState::Pressed;
                    if let Some(win) = app.get_webview_window("main") {
                        if action == "clipboard" {
                            if pressed {
                                let _ = win.unminimize();
                                let _ = win.show();
                                let _ = win.set_focus();
                                let _ = win.emit("global-clipboard", ());
                            }
                        } else if action == "talk" {
                            if pressed {
                                let _ = win.unminimize();
                                let _ = win.show();
                            }
                            let _ = win.emit("global-talk", pressed);
                        } else if pressed {
                            if win.is_visible().unwrap_or(false)
                                && !win.is_minimized().unwrap_or(false)
                            {
                                let _ = win.emit("suspend-voice", ());
                                let _ = win.hide();
                            } else {
                                let _ = win.unminimize();
                                let _ = win.show();
                                let _ = win.set_focus();
                            }
                        }
                    }
                })
                .map_err(|_| {
                    format!(
                        "{} is unavailable. Choose a different shortcut.",
                        match action {
                            "talk" => &talk,
                            "clipboard" => &clipboard,
                            _ => &toggle,
                        }
                    )
                })?;
        }
    }
    Ok(())
}

fn main() {
    // Keep WebGL hardware acceleration, antialiasing and animation cadence.
    // Rasterize the surrounding HTML on the CPU instead of keeping a second
    // GPU tile cache for one small transparent window. Retain Wry defaults.
    #[cfg(all(windows, not(debug_assertions)))]
    {
        let key = "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS";
        let mut flags = std::env::var_os(key).unwrap_or_default();
        flags.push(" --enable-low-end-device-mode --js-flags=--optimize-for-size --disable-gpu-rasterization");
        std::env::set_var(key, flags);
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(AtomicBool::new(false))
        .manage(Mutex::new((0_i32, 0_i32)))
        .manage(Arc::new(Mutex::new(PythonProcess::new(PYTHON_PORT))) as SharedPython)
        .invoke_handler(tauri::generate_handler![
            desktop_context,
            companion_bounds,
            launch_at_login,
            desktop_shortcuts,
            set_clickthrough,
            resize_window,
            minimize_window,
            hide_window,
            get_backend_port,
            get_backend_status,
            restart_backend,
        ])
        .setup(|app| {
            // --- Start Python backend ---
            {
                let state: tauri::State<'_, SharedPython> = app.state();
                let mut proc = state.lock().unwrap();
                if !proc.start(app.handle()) {
                    return Err(
                        "Could not start Salieri. Extract the entire archive, including backend/."
                            .into(),
                    );
                }
            }

            // --- Monitor Python backend (restart on crash) ---
            {
                let monitor_handle = app.handle().clone();
                let state = app.state::<SharedPython>().inner().clone();
                std::thread::spawn(move || {
                    // Wait a bit before first check to let it boot
                    std::thread::sleep(Duration::from_secs(3));
                    loop {
                        std::thread::sleep(Duration::from_secs(5));

                        let mut proc = state.lock().unwrap();
                        if !proc.is_running() {
                            log::warn!("Python backend died â€” restarting...");
                            let _ = monitor_handle.emit(
                                "backend-status",
                                BackendStatus {
                                    running: false,
                                    port: PYTHON_PORT,
                                },
                            );

                            // Delay before restart
                            drop(proc);
                            std::thread::sleep(Duration::from_secs(2));
                            let mut proc = state.lock().unwrap();
                            if proc.start(&monitor_handle) {
                                let _ = monitor_handle.emit(
                                    "backend-status",
                                    BackendStatus {
                                        running: true,
                                        port: PYTHON_PORT,
                                    },
                                );
                            }
                        }
                    }
                });
            }

            // --- System tray ---
            let show_item = MenuItem::with_id(app, "show", "Show Salieri", true, None::<&str>)?;
            let hide_item = MenuItem::with_id(app, "hide", "Hide Salieri", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &hide_item, &quit_item])?;

            let _tray = TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .menu(&menu)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.unminimize();
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                    "hide" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.emit("suspend-voice", ());
                            let _ = win.hide();
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .build(app)?;

            // --- Cursor-position poll for click-through toggle ---
            #[cfg(target_os = "windows")]
            {
                let poll_handle = app.handle().clone();
                std::thread::spawn(move || {
                    use windows::Win32::Foundation::POINT;
                    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

                    let mut last_cursor = None;
                    let mut webview_visible = true;
                    let mut low_memory = false;
                    let mut last_hit = std::time::Instant::now();
                    let mut inside = false;
                    loop {
                        let expanded = poll_handle.state::<AtomicBool>().load(Ordering::Relaxed);
                        let delay = if !webview_visible || expanded {
                            100
                        } else if inside {
                            20
                        } else {
                            50
                        };
                        std::thread::sleep(Duration::from_millis(delay));

                        if let Some(win) = poll_handle.get_webview_window("main") {
                            // Hiding the host HWND alone leaves WebView2 rendering in the tray.
                            // Propagate all tray, hotkey and minimize transitions to the controller.
                            let visible = win.is_visible().unwrap_or(true)
                                && !win.is_minimized().unwrap_or(false);
                            let passive = !visible || !expanded;
                            let changed = visible != webview_visible;
                            if changed || low_memory != passive {
                                if win
                                    .with_webview(move |webview| unsafe {
                                        use webview2_com::Microsoft::Web::WebView2::Win32::{
                                            ICoreWebView2_19,
                                            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
                                            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
                                        };
                                        use windows_core::Interface;
                                        let controller = webview.controller();
                                        if changed {
                                            let _ = controller.SetIsVisible(visible);
                                        }
                                        // Keep timers and the backend connection alive. Older
                                        // WebView2 runtimes may lack the optional memory hint.
                                        if let Ok(view) = controller
                                            .CoreWebView2()
                                            .and_then(|v| v.cast::<ICoreWebView2_19>())
                                        {
                                            let target = if passive {
                                                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
                                            } else {
                                                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
                                            };
                                            let _ = view.SetMemoryUsageTargetLevel(target);
                                        }
                                    })
                                    .is_ok()
                                {
                                    webview_visible = visible;
                                    low_memory = passive;
                                }
                            }
                            if !visible || expanded {
                                last_cursor = None;
                                inside = false;
                                continue;
                            }

                            let mut cursor = POINT::default();
                            unsafe {
                                let _ = GetCursorPos(&mut cursor);
                            }

                            if let (Ok(pos), Ok(size)) = (win.outer_position(), win.outer_size()) {
                                let x = cursor.x - pos.x;
                                let y = cursor.y - pos.y;
                                let moved = last_cursor != Some((x, y));
                                if moved {
                                    let scale = win.scale_factor().unwrap_or(1.0);
                                    let _ = win.emit("gaze", (x as f64 / scale, y as f64 / scale));
                                    last_cursor = Some((x, y));
                                }
                                let point = if x >= 0
                                    && y >= 0
                                    && x < size.width as i32
                                    && y < size.height as i32
                                {
                                    let scale = win.scale_factor().unwrap_or(1.0);
                                    Some((x as f64 / scale, y as f64 / scale))
                                } else {
                                    None
                                };
                                // Movement and boundary crossings need an immediate hit test.
                                // A stationary cursor only needs to follow the animated silhouette.
                                if point.is_some() != inside
                                    || (inside
                                        && (moved
                                            || last_hit.elapsed() >= Duration::from_millis(100)))
                                {
                                    last_hit = std::time::Instant::now();
                                    let _ = win.emit("cursor-in-window", point);
                                }
                                inside = point.is_some();
                            }
                        }
                    }
                });
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::Resized(_))
                && window.is_minimized().unwrap_or(false)
            {
                let _ = window.emit("suspend-voice", ());
            }
        })
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                app.state::<SharedPython>().lock().unwrap().stop();
            }
        });
}
