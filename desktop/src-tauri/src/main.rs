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

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(AtomicBool::new(false))
        .manage(Mutex::new((0_i32, 0_i32)))
        .manage(Arc::new(Mutex::new(PythonProcess::new(PYTHON_PORT))) as SharedPython)
        .invoke_handler(tauri::generate_handler![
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
                            log::warn!("Python backend died — restarting...");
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

            // --- Global shortcut: Alt+Shift+S ---
            use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut};

            let shortcut = Shortcut::new(Some(Modifiers::ALT | Modifiers::SHIFT), Code::KeyS);
            let app_handle = app.handle().clone();
            if let Err(err) =
                app.global_shortcut()
                    .on_shortcut(shortcut, move |_app, _shortcut, event| {
                        if event.state != tauri_plugin_global_shortcut::ShortcutState::Pressed {
                            return;
                        }
                        if let Some(win) = app_handle.get_webview_window("main") {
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
                    })
            {
                log::warn!("Shortcut unavailable: {}", err);
            }

            // --- Cursor-position poll for click-through toggle ---
            #[cfg(target_os = "windows")]
            {
                let poll_handle = app.handle().clone();
                std::thread::spawn(move || {
                    use windows::Win32::Foundation::POINT;
                    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

                    let mut inside = false;
                    loop {
                        if poll_handle.state::<AtomicBool>().load(Ordering::Relaxed) {
                            inside = false;
                            std::thread::sleep(Duration::from_millis(100));
                            continue;
                        }
                        std::thread::sleep(Duration::from_millis(if inside { 20 } else { 50 }));

                        if let Some(win) = poll_handle.get_webview_window("main") {
                            if !win.is_visible().unwrap_or(false)
                                || win.is_minimized().unwrap_or(false)
                            {
                                continue;
                            }

                            let mut cursor = POINT::default();
                            unsafe {
                                let _ = GetCursorPos(&mut cursor);
                            }

                            if let (Ok(pos), Ok(size)) = (win.outer_position(), win.outer_size()) {
                                let x = cursor.x - pos.x;
                                let y = cursor.y - pos.y;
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
                                // Send one leave event instead of waking the WebView on every idle tick.
                                if point.is_some() || inside {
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
