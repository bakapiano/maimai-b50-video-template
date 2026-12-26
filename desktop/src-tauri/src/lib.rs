use serde::Deserialize;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{Manager, RunEvent, Url, WebviewUrl, WebviewWindowBuilder};

#[derive(Debug, Deserialize)]
struct BridgeReadyInfo {
    url: String,
    #[allow(dead_code)]
    port: u16,
}

struct BridgePaths {
    is_portable: bool,
    node_bin: Option<PathBuf>,
    runtime_dir: Option<PathBuf>,
    server_script: PathBuf,
    project_root: PathBuf,
    editor_dist: Option<PathBuf>,
    default_out_dir: Option<PathBuf>,
    resolution_source: &'static str,
}

struct BridgeState {
    child: Mutex<Option<Child>>,
    ready_file: Mutex<Option<PathBuf>>,
}

#[cfg(target_os = "windows")]
fn show_native_warning(title: &str, message: &str) {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;

    #[link(name = "user32")]
    extern "system" {
        fn MessageBoxW(hwnd: *mut std::ffi::c_void, text: *const u16, caption: *const u16, utype: u32) -> i32;
    }

    let to_wide = |s: &str| -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
    };
    let w_title = to_wide(title);
    let w_msg = to_wide(message);
    const MB_OK: u32 = 0x0000_0000;
    const MB_ICONWARNING: u32 = 0x0000_0030;
    unsafe {
        MessageBoxW(std::ptr::null_mut(), w_msg.as_ptr(), w_title.as_ptr(), MB_OK | MB_ICONWARNING);
    }
}

#[cfg(not(target_os = "windows"))]
fn show_native_warning(title: &str, message: &str) {
    eprintln!("[{title}] {message}");
}

#[cfg(target_os = "windows")]
fn open_in_default_browser(url: &str) {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;

    #[link(name = "shell32")]
    extern "system" {
        fn ShellExecuteW(
            hwnd: *mut std::ffi::c_void,
            lp_operation: *const u16,
            lp_file: *const u16,
            lp_parameters: *const u16,
            lp_directory: *const u16,
            n_show_cmd: i32,
        ) -> isize;
    }

    let to_wide = |s: &str| -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
    };
    let op = to_wide("open");
    let target = to_wide(url);
    const SW_SHOWNORMAL: i32 = 1;
    let res = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            op.as_ptr(),
            target.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            SW_SHOWNORMAL,
        )
    };
    if res <= 32 {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        log_line(&format!("ShellExecuteW returned {res}, falling back to rundll32 for {url}"));
        let _ = Command::new("rundll32.exe")
            .args(["url.dll,FileProtocolHandler", url])
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
    }
}

#[cfg(target_os = "macos")]
fn open_in_default_browser(url: &str) {
    let _ = Command::new("open").arg(url).spawn();
}

#[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
fn open_in_default_browser(url: &str) {
    let _ = Command::new("xdg-open").arg(url).spawn();
}

fn is_internal_webview_url(url: &Url) -> bool {
    match url.scheme() {
        "tauri" | "about" | "blob" | "data" => true,
        "http" | "https" => matches!(
            url.host_str(),
            Some("127.0.0.1") | Some("localhost") | Some("tauri.localhost")
        ),
        _ => false,
    }
}

fn desktop_log_path() -> PathBuf {
    std::env::temp_dir().join("maimai-b50-studio-desktop.log")
}

fn bridge_output_log_path() -> PathBuf {
    std::env::temp_dir().join("maimai-b50-studio-bridge.log")
}

fn log_line(msg: &str) {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let line = format!("[ts={ts} pid={}] {msg}", std::process::id());
    eprintln!("[Tauri] {line}");
    if let Ok(mut f) = OpenOptions::new()
        .create(true)
        .append(true)
        .open(desktop_log_path())
    {
        let _ = writeln!(f, "{line}");
    }
}

fn is_inside_zip_preview_temp(exe_path: &Path) -> bool {
    let lower = exe_path.to_string_lossy().to_lowercase();
    let in_temp = lower.contains("\\temp\\");
    if !in_temp {
        return false;
    }
    lower.contains(".zip\\")
        || lower.contains("\\temp\\temp")
        || lower.contains("\\rar$")
        || lower.contains("\\7zo")
        || lower.contains("\\wz")
}

fn is_installed_app_dir(exe_dir: &Path) -> bool {
    if exe_dir.join("Uninstall.exe").is_file() {
        return true;
    }
    let lower = exe_dir.to_string_lossy().to_lowercase();
    lower.contains("\\programs\\") || lower.contains("\\program files")
}

fn resolve_portable_default_out_dir(exe_dir: &Path) -> PathBuf {
    if let Ok(env_out) = std::env::var("B50_DEFAULT_OUT_DIR") {
        let trimmed = env_out.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    if is_installed_app_dir(exe_dir) {
        if let Ok(profile) = std::env::var("USERPROFILE") {
            if !profile.trim().is_empty() {
                return PathBuf::from(profile)
                    .join("Videos")
                    .join("maimai-b50-video-studio");
            }
        }
    }
    exe_dir.join("output")
}

fn is_project_root(dir: &Path) -> bool {
    dir.join("package.json").is_file()
        && dir.join("src").join("render-clip-cli.ts").is_file()
        && dir.join("desktop").join("server.mjs").is_file()
}

fn build_paths_from_root(root: PathBuf, source: &'static str) -> BridgePaths {
    let server_script = root.join("desktop").join("server.mjs");
    let dist = root.join("editor").join("dist");
    let editor_dist = if dist.join("index.html").is_file() {
        Some(dist)
    } else {
        None
    };
    BridgePaths {
        is_portable: false,
        node_bin: None,
        runtime_dir: None,
        server_script,
        project_root: root,
        editor_dist,
        default_out_dir: None,
        resolution_source: source,
    }
}

fn search_ancestors_for_root(start: &Path, max_depth: usize) -> Option<PathBuf> {
    let mut cur = Some(start);
    for _ in 0..=max_depth {
        let dir = cur?;
        if is_project_root(dir) {
            return Some(dir.to_path_buf());
        }
        cur = dir.parent();
    }
    None
}

fn locate_bridge_paths(app: &tauri::App) -> BridgePaths {
    // 0. PORTABLE / INSTALLED BUNDLE FIRST:
    //    <exe_dir>\resources\runtime\node.exe + <exe_dir>\resources\app\server.mjs
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let runtime_dir = exe_dir.join("resources").join("runtime");
            let portable_node = runtime_dir.join(if cfg!(target_os = "windows") {
                "node.exe"
            } else {
                "node"
            });
            let portable_app = exe_dir.join("resources").join("app");
            let portable_server = portable_app.join("server.mjs");

            if portable_node.is_file() && portable_server.is_file() {
                let dist = portable_app.join("editor").join("dist");
                let editor_dist = if dist.join("index.html").is_file() {
                    Some(dist)
                } else {
                    None
                };
                let default_out_dir = resolve_portable_default_out_dir(exe_dir);
                return BridgePaths {
                    is_portable: true,
                    node_bin: Some(portable_node),
                    runtime_dir: Some(runtime_dir),
                    server_script: portable_server,
                    project_root: portable_app,
                    editor_dist,
                    default_out_dir: Some(default_out_dir),
                    resolution_source: if is_installed_app_dir(exe_dir) {
                        "installed_bundle"
                    } else {
                        "portable_bundle"
                    },
                };
            }

            // Friendly guard if user double-clicked directly inside an unextracted .zip preview
            if is_inside_zip_preview_temp(&exe_path) {
                log_line(&format!(
                    "Detected unextracted ZIP preview launch at {} (missing sibling resources/runtime/node.exe)",
                    exe_path.display()
                ));
                show_native_warning(
                    "maimai B50 Video Studio — 请先解压压缩包",
                    "检测到您正在压缩包内直接双击预览运行本程序。\n\n请先右键点击 .zip 压缩包选择「全部解压缩」，然后进入解压后的完整文件夹，再双击运行 maimai-b50-video-studio.exe！",
                );
                std::process::exit(0);
            }
        }
    }

    // 1. Explicit user/env override (B50_STUDIO_ROOT)
    if let Ok(env_root) = std::env::var("B50_STUDIO_ROOT") {
        let p = PathBuf::from(env_root);
        if is_project_root(&p) {
            return build_paths_from_root(p, "env:B50_STUDIO_ROOT");
        }
    }

    // 2. Walk up from the running executable (handles target/release/ in dev repo)
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            if let Some(root) = search_ancestors_for_root(exe_dir, 6) {
                return build_paths_from_root(root, "exe_ancestors");
            }
        }
    }

    // 3. Walk up from current working directory
    if let Ok(cwd) = std::env::current_dir() {
        if let Some(root) = search_ancestors_for_root(&cwd, 6) {
            return build_paths_from_root(root, "cwd_ancestors");
        }
    }

    // 4. Compile-time repository root fallback (dev machine trial copies)
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    if let Some(repo_root) = manifest_dir.parent().and_then(|p| p.parent()) {
        if is_project_root(repo_root) {
            return build_paths_from_root(repo_root.to_path_buf(), "compile_time_repo_root");
        }
    }

    // 5. Bundled resource fallback
    if let Ok(resource_dir) = app.path().resource_dir() {
        for candidate in [
            resource_dir.join("server.mjs"),
            resource_dir.join("_up_").join("server.mjs"),
        ] {
            if candidate.is_file() {
                let project_root = candidate
                    .parent()
                    .and_then(|p| p.parent())
                    .unwrap_or(&resource_dir)
                    .to_path_buf();
                return BridgePaths {
                    is_portable: false,
                    node_bin: None,
                    runtime_dir: None,
                    server_script: candidate,
                    project_root,
                    editor_dist: None,
                    default_out_dir: None,
                    resolution_source: "bundled_resource",
                };
            }
        }
    }

    let fallback_root = manifest_dir
        .parent()
        .and_then(|p| p.parent())
        .unwrap_or(&manifest_dir)
        .to_path_buf();
    build_paths_from_root(fallback_root, "fallback_unresolved")
}

fn find_system_node_executable() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        if Command::new("node")
            .arg("--version")
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
        {
            return PathBuf::from("node");
        }

        let mut candidates = vec![
            PathBuf::from(r"C:\Program Files\nodejs\node.exe"),
            PathBuf::from(r"C:\Program Files (x86)\nodejs\node.exe"),
            PathBuf::from(r"D:\nodejs\node.exe"),
        ];
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            candidates.push(
                PathBuf::from(local_app_data)
                    .join("Programs")
                    .join("nodejs")
                    .join("node.exe"),
            );
        }
        if let Ok(nvm_symlink) = std::env::var("NVM_SYMLINK") {
            candidates.push(PathBuf::from(nvm_symlink).join("node.exe"));
        }
        for candidate in candidates {
            if candidate.is_file() {
                return candidate;
            }
        }
    }
    PathBuf::from("node")
}

fn terminate_child(child: &mut Child) {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let _ = Command::new("taskkill")
            .args(["/PID", &child.id().to_string(), "/T", "/F"])
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    let _ = child.kill();
    let _ = child.wait();
}

fn read_tail(path: &Path, max_chars: usize) -> String {
    match fs::read_to_string(path) {
        Ok(s) => {
            if s.len() <= max_chars {
                s.trim().to_string()
            } else {
                s[s.len() - max_chars..].trim().to_string()
            }
        }
        Err(_) => String::new(),
    }
}

fn start_local_bridge(paths: &BridgePaths) -> Result<(Child, BridgeReadyInfo, PathBuf), String> {
    let exe_display = std::env::current_exe()
        .map(|p| p.display().to_string())
        .unwrap_or_else(|_| "<unknown>".into());
    let cwd_display = std::env::current_dir()
        .map(|p| p.display().to_string())
        .unwrap_or_else(|_| "<unknown>".into());
    let node_bin = paths
        .node_bin
        .clone()
        .unwrap_or_else(find_system_node_executable);

    log_line(&format!(
        "Startup diagnostics: exe={} | cwd={} | portable={} | source={} | appRoot={} | serverScript={} (exists={}) | editorDist={} | defaultOutDir={} | node={}",
        exe_display,
        cwd_display,
        paths.is_portable,
        paths.resolution_source,
        paths.project_root.display(),
        paths.server_script.display(),
        paths.server_script.is_file(),
        paths
            .editor_dist
            .as_ref()
            .map(|p| p.display().to_string())
            .unwrap_or_else(|| "<none>".into()),
        paths
            .default_out_dir
            .as_ref()
            .map(|p| p.display().to_string())
            .unwrap_or_else(|| "<default>".into()),
        node_bin.display()
    ));

    if !paths.server_script.is_file() {
        return Err(format!(
            "未找到内置运行目录 resources/runtime/node.exe 与 resources/app/server.mjs（检查路径：{}）。请先完整解压便携版 .zip，切勿单独移动 exe 文件。",
            paths.server_script.display()
        ));
    }

    let ready_file = std::env::temp_dir().join(format!(
        "b50-studio-ready-{}.json",
        std::process::id()
    ));
    let _ = fs::remove_file(&ready_file);

    let bridge_log = bridge_output_log_path();
    let stdout_stdio = File::create(&bridge_log)
        .map(Stdio::from)
        .unwrap_or_else(|_| Stdio::null());
    let stderr_stdio = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&bridge_log)
        .map(Stdio::from)
        .unwrap_or_else(|_| Stdio::null());

    let mut cmd = Command::new(&node_bin);
    cmd.arg(&paths.server_script)
        .arg("--port")
        .arg("0")
        .arg("--ready-file")
        .arg(&ready_file)
        .current_dir(&paths.project_root)
        .stdin(Stdio::null())
        .stdout(stdout_stdio)
        .stderr(stderr_stdio);

    if let Some(ref dist_dir) = paths.editor_dist {
        cmd.arg("--editor-dist").arg(dist_dir);
    }

    if let Some(ref out_dir) = paths.default_out_dir {
        cmd.arg("--out-dir").arg(out_dir);
        cmd.env("B50_DEFAULT_OUT_DIR", out_dir);
    }

    if paths.is_portable {
        cmd.env("B50_PORTABLE_ROOT", &paths.project_root);
    }

    if let Some(ref runtime_dir) = paths.runtime_dir {
        let sep = if cfg!(target_os = "windows") { ";" } else { ":" };
        let existing_path = std::env::var("PATH").unwrap_or_default();
        let new_path = if existing_path.is_empty() {
            runtime_dir.display().to_string()
        } else {
            format!("{}{sep}{existing_path}", runtime_dir.display())
        };
        cmd.env("PATH", new_path);
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = cmd.spawn().map_err(|e| {
        format!(
            "无法启动内置 Node 引擎 (`{}`): {e}。请确保已完整解压便携版 .zip 或使用安装版 setup.exe 安装。",
            node_bin.display()
        )
    })?;

    let deadline = Instant::now() + Duration::from_secs(25);
    while Instant::now() < deadline {
        if let Ok(Some(status)) = child.try_wait() {
            let tail = read_tail(&bridge_log, 600);
            return Err(format!(
                "Local Node bridge exited early ({status}). Bridge output: {tail}"
            ));
        }
        if let Ok(raw) = fs::read_to_string(&ready_file) {
            if let Ok(info) = serde_json::from_str::<BridgeReadyInfo>(&raw) {
                if !info.url.is_empty() {
                    log_line(&format!(
                        "Local bridge ready at {} (childPid={}, portable={}, bridgeLog={})",
                        info.url,
                        child.id(),
                        paths.is_portable,
                        bridge_log.display()
                    ));
                    return Ok((child, info, ready_file));
                }
            }
        }
        thread::sleep(Duration::from_millis(100));
    }

    terminate_child(&mut child);
    let tail = read_tail(&bridge_log, 600);
    Err(format!(
        "Timed out waiting for local desktop bridge server. Bridge output: {tail}"
    ))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let bridge_state = BridgeState {
        child: Mutex::new(None),
        ready_file: Mutex::new(None),
    };

    let app = tauri::Builder::default()
        .manage(bridge_state)
        .setup(|app| {
            let paths = locate_bridge_paths(app);
            let (webview_url, init_script, window_title) = match start_local_bridge(&paths) {
                Ok((child, info, ready_file)) => {
                    let state = app.state::<BridgeState>();
                    if let Ok(mut guard) = state.child.lock() {
                        *guard = Some(child);
                    }
                    if let Ok(mut guard) = state.ready_file.lock() {
                        *guard = Some(ready_file);
                    }
                    let api_base = format!("{}/local-api", info.url.trim_end_matches('/'));
                    let script = format!(
                        "window.__B50_DESKTOP_API__ = Object.freeze({{ baseUrl: {:?}, version: \"1.0.0\", githubRequired: false }}); window.dispatchEvent(new Event(\"b50-desktop-api-ready\"));",
                        api_base
                    );
                    match Url::parse(&info.url) {
                        Ok(parsed_url) => {
                            log_line(&format!(
                                "Final WebView URL: {} (Desktop mode active)",
                                parsed_url
                            ));
                            (
                                WebviewUrl::External(parsed_url),
                                Some(script),
                                "maimai B50 Video Studio (Desktop)".to_string(),
                            )
                        }
                        Err(e) => {
                            log_line(&format!("Invalid bridge URL '{}': {e}", info.url));
                            (
                                WebviewUrl::App("index.html".into()),
                                Some(script),
                                "maimai B50 Video Studio (Desktop)".to_string(),
                            )
                        }
                    }
                }
                Err(err) => {
                    log_line(&format!("ERROR starting local desktop bridge: {err}"));
                    log_line("Final WebView URL: app://index.html (FALLBACK — local bridge unavailable)");
                    show_native_warning(
                        "maimai B50 Video Studio — 缺少本地运行文件",
                        &format!(
                            "本地渲染引擎未能启动：\n{}\n\n如果您下载的是便携版 .zip，请先右键选择「全部解压缩」，不要直接把 exe 单独拖出或留在压缩包内双击运行。\n（诊断日志：{}）",
                            err,
                            desktop_log_path().display()
                        ),
                    );
                    let banner_msg = format!(
                        "桌面本地渲染服务启动失败：{}（详细日志：{}）",
                        err,
                        desktop_log_path().display()
                    );
                    let err_script = format!(
                        "window.__B50_DESKTOP_BRIDGE_ERROR__ = {:?}; window.addEventListener('DOMContentLoaded', () => {{ const d = document.createElement('div'); d.style.cssText = 'position:fixed;bottom:12px;left:12px;right:12px;z-index:99999;background:#7f1d1d;color:#fecaca;border:1px solid #ef4444;border-radius:10px;padding:10px 14px;font:12px/1.5 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.45)'; d.textContent = window.__B50_DESKTOP_BRIDGE_ERROR__; document.body.appendChild(d); }});",
                        banner_msg
                    );
                    (
                        WebviewUrl::App("index.html".into()),
                        Some(err_script),
                        "maimai B50 Video Studio (Desktop — Local Bridge Error)".to_string(),
                    )
                }
            };

            let mut builder = WebviewWindowBuilder::new(app, "main", webview_url)
                .title(window_title)
                .inner_size(1440.0, 920.0)
                .min_inner_size(1024.0, 680.0)
                .resizable(true)
                .center()
                .on_navigation(|url| {
                    if is_internal_webview_url(url) {
                        true
                    } else {
                        if matches!(url.scheme(), "http" | "https") {
                            log_line(&format!("Opening external navigation in system browser: {url}"));
                            open_in_default_browser(url.as_str());
                        }
                        false
                    }
                })
                .on_new_window(|url, _features| {
                    if matches!(url.scheme(), "http" | "https") {
                        log_line(&format!("Opening new-window URL in system browser: {url}"));
                        open_in_default_browser(url.as_str());
                    }
                    tauri::webview::NewWindowResponse::Deny
                });

            if let Some(script) = init_script {
                builder = builder.initialization_script(&script);
            }

            builder.build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building maimai B50 Video Studio Desktop");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            let state = app_handle.state::<BridgeState>();
            if let Ok(mut guard) = state.child.lock() {
                if let Some(mut child) = guard.take() {
                    log_line(&format!("Stopping local bridge (pid={})", child.id()));
                    terminate_child(&mut child);
                }
            }
            if let Ok(mut guard) = state.ready_file.lock() {
                if let Some(path) = guard.take() {
                    let _ = fs::remove_file(path);
                }
            };
        }
    });
}
