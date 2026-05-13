use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fs,
    io::{ErrorKind, Read, Write},
    net::{TcpStream, ToSocketAddrs},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::Mutex,
    time::Duration,
};
use tauri::{window::Color, AppHandle, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const PET_WINDOW_LABEL: &str = "pet";
const PET_WINDOW_TITLE: &str = "Tsukuyomi Space - Pet";
const PET_WINDOW_WIDTH: f64 = 380.0;
const PET_WINDOW_HEIGHT: f64 = 560.0;
const PET_WINDOW_MARGIN: f64 = 24.0;
const HERMES_RUNTIME_DIR: &str = "tsukuyomi-agent";
const HERMES_DEFAULT_COMMAND: &str = "hermes";
const HERMES_DEFAULT_ARGS: [&str; 3] = ["gateway", "run", "--replace"];
const HERMES_DEFAULT_API_BASE_URL: &str = "http://127.0.0.1:8642/v1";
const HERMES_DEFAULT_HEALTH_URL: &str = "http://127.0.0.1:8642/health";
const HERMES_CONNECT_TIMEOUT_MS: u64 = 4500;
const HERMES_REQUEST_TIMEOUT_MS: u64 = 300_000;
const HERMES_API_SERVER_KEY: &str = "tsukuyomi-space-local-agent";
const HERMES_INSTALL_URL_UNIX: &str = "https://raw.githubusercontent.com/NousResearch/hermes-agent/main/scripts/install.sh";
const HERMES_INSTALL_URL_WINDOWS: &str = "https://raw.githubusercontent.com/NousResearch/hermes-agent/main/scripts/install.ps1";

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct HermesProcessOptions {
    command: Option<String>,
    args: Option<Vec<String>>,
    api_base_url: Option<String>,
    health_url: Option<String>,
    force_replace: Option<bool>,
}

#[derive(Clone, Debug)]
struct ResolvedHermesProcess {
    command: String,
    args: Vec<String>,
    api_base_url: String,
    health_url: String,
    force_replace: bool,
}

#[derive(Clone, Debug)]
struct HermesPaths {
    root: PathBuf,
    home: PathBuf,
    config: PathBuf,
    config_yaml: PathBuf,
    state: PathBuf,
    logs: PathBuf,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct HermesPublicPaths {
    root: String,
    home: String,
    config: String,
    config_yaml: String,
    state: String,
    logs: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct HermesSnapshot {
    status: String,
    message: String,
    running: bool,
    available: bool,
    managed: bool,
    pid: Option<u32>,
    command: String,
    args: Vec<String>,
    api_base_url: String,
    health_url: String,
    paths: HermesPublicPaths,
    install_status: String,
    installed: bool,
    install_path: Option<String>,
}

struct HermesManager {
    child: Mutex<Option<Child>>,
}

#[derive(Clone, Debug)]
struct HermesCommandResolution {
    command: String,
    args_prefix: Vec<String>,
    python_path_entries: Vec<PathBuf>,
    installed: bool,
    install_path: Option<PathBuf>,
}

impl HermesManager {
    fn new() -> Self {
        Self {
            child: Mutex::new(None),
        }
    }
}

impl ResolvedHermesProcess {
    fn from_options(options: Option<HermesProcessOptions>) -> Self {
        let options = options.unwrap_or(HermesProcessOptions {
            command: None,
            args: None,
            api_base_url: None,
            health_url: None,
            force_replace: None,
        });
        let command = options
            .command
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| HERMES_DEFAULT_COMMAND.to_string());
        let args = options
            .args
            .unwrap_or_default()
            .into_iter()
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
            .collect::<Vec<_>>();
        let api_base_url = options
            .api_base_url
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| HERMES_DEFAULT_API_BASE_URL.to_string());
        let health_url = options
            .health_url
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| HERMES_DEFAULT_HEALTH_URL.to_string());

        let args = if args.is_empty()
            || args_match(&args, &["serve"])
            || args_match(&args, &["gateway"])
            || args_match(&args, &["gateway", "run"])
        {
            default_hermes_args()
        } else {
            args
        };

        Self {
            command,
            args,
            api_base_url,
            health_url,
            force_replace: options.force_replace.unwrap_or(false),
        }
    }
}

fn default_hermes_args() -> Vec<String> {
    HERMES_DEFAULT_ARGS.iter().map(|value| (*value).to_string()).collect()
}

fn args_match(args: &[String], expected: &[&str]) -> bool {
    args.len() == expected.len()
        && args
            .iter()
            .zip(expected.iter())
            .all(|(left, right)| left.eq_ignore_ascii_case(right))
}

impl HermesPaths {
    fn public(&self) -> HermesPublicPaths {
        HermesPublicPaths {
            root: path_text(&self.root),
            home: path_text(&self.home),
            config: path_text(&self.config),
            config_yaml: path_text(&self.config_yaml),
            state: path_text(&self.state),
            logs: path_text(&self.logs),
        }
    }
}

fn path_text(path: &Path) -> String {
    path.to_string_lossy().to_string()
}

fn hermes_paths(app: &AppHandle) -> Result<HermesPaths, String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|err| err.to_string())?
        .join(HERMES_RUNTIME_DIR);
    Ok(HermesPaths {
        home: root.join("hermes-home"),
        config: root.join("agent-config.json"),
        config_yaml: root.join("hermes-home").join("config.yaml"),
        state: root.join("runtime.json"),
        logs: root.join("logs"),
        root,
    })
}

fn ensure_hermes_dirs(paths: &HermesPaths) -> Result<(), String> {
    fs::create_dir_all(&paths.root).map_err(|err| err.to_string())?;
    fs::create_dir_all(&paths.home).map_err(|err| err.to_string())?;
    fs::create_dir_all(&paths.logs).map_err(|err| err.to_string())?;
    set_secure_dir(&paths.root)?;
    set_secure_dir(&paths.home)?;
    set_secure_dir(&paths.logs)?;
    Ok(())
}

fn python_binary_names() -> Vec<&'static str> {
    if cfg!(windows) {
        vec!["python.exe", "python3.exe"]
    } else {
        vec!["python", "python3", "python3.11"]
    }
}

fn hermes_launcher_names() -> Vec<&'static str> {
    if cfg!(windows) {
        vec!["hermes.exe", "hermes.cmd", "hermes.bat"]
    } else {
        vec!["hermes"]
    }
}

fn python_path_entries(root: &Path) -> Vec<PathBuf> {
    let mut entries = vec![root.to_path_buf()];
    let unix_lib = root.join("venv").join("lib");
    if let Ok(children) = fs::read_dir(unix_lib) {
        for child in children.flatten() {
            let site_packages = child.path().join("site-packages");
            if site_packages.exists() {
                entries.push(site_packages);
            }
        }
    }
    let windows_site_packages = root.join("venv").join("Lib").join("site-packages");
    if windows_site_packages.exists() {
        entries.push(windows_site_packages);
    }
    entries
}

fn path_resolution(command: PathBuf) -> HermesCommandResolution {
    HermesCommandResolution {
        command: path_text(&command),
        args_prefix: Vec::new(),
        python_path_entries: Vec::new(),
        installed: true,
        install_path: Some(command),
    }
}

fn runtime_resolution(root: &Path) -> Option<HermesCommandResolution> {
    let python_candidate = if cfg!(windows) {
        root.join("python").join("python.exe")
    } else {
        root.join("python").join("bin").join("python3.11")
    };
    if python_candidate.exists() {
        return Some(HermesCommandResolution {
            command: path_text(&python_candidate),
            args_prefix: vec!["-m".into(), "hermes_cli.main".into()],
            python_path_entries: python_path_entries(root),
            installed: true,
            install_path: Some(python_candidate),
        });
    }

    let scripts_dir = if cfg!(windows) { "Scripts" } else { "bin" };
    for python_name in python_binary_names() {
        let candidate = root.join("venv").join(scripts_dir).join(python_name);
        if candidate.exists() {
            return Some(HermesCommandResolution {
                command: path_text(&candidate),
                args_prefix: vec!["-m".into(), "hermes_cli.main".into()],
                python_path_entries: python_path_entries(root),
                installed: true,
                install_path: Some(candidate),
            });
        }
    }

    for launcher_name in hermes_launcher_names() {
        let candidate = root.join("venv").join(scripts_dir).join(launcher_name);
        if candidate.exists() {
            return Some(path_resolution(candidate));
        }
    }

    for launcher_name in hermes_launcher_names() {
        let candidate = root.join(launcher_name);
        if candidate.exists() {
            return Some(HermesCommandResolution {
                command: path_text(&candidate),
                args_prefix: Vec::new(),
                python_path_entries: python_path_entries(root),
                installed: true,
                install_path: Some(candidate),
            });
        }
    }

    None
}

fn bundled_hermes_resolutions(app: &AppHandle) -> Vec<HermesCommandResolution> {
    app.path()
        .resource_dir()
        .ok()
        .map(|resource_dir| {
            [resource_dir.join("hermes-agent"), resource_dir.join("hermes")]
                .into_iter()
                .filter_map(|root| runtime_resolution(&root))
                .chain(
                    hermes_launcher_names()
                        .into_iter()
                        .map(move |name| resource_dir.join(name))
                        .filter(|path| path.exists())
                        .map(path_resolution),
                )
                .collect()
        })
        .unwrap_or_default()
}

fn app_owned_hermes_resolutions(paths: &HermesPaths) -> Vec<HermesCommandResolution> {
    let binary_name = if cfg!(windows) { "hermes.exe" } else { "hermes" };
    let install_dir = paths.home.join("hermes-agent");
    let mut resolutions = Vec::new();
    if let Some(resolution) = runtime_resolution(&install_dir) {
        resolutions.push(resolution);
    }
    let candidates = if cfg!(windows) {
        vec![
            paths.home.join("bin").join("hermes.cmd"),
            paths.home.join("bin").join("hermes.bat"),
            paths.home.join("bin").join(binary_name),
            paths.home.join("Scripts").join("hermes.cmd"),
            paths.home.join("Scripts").join("hermes.bat"),
            paths.home.join("Scripts").join(binary_name),
            paths.root.join("bin").join(binary_name),
        ]
    } else {
        vec![
            paths.home.join("bin").join(binary_name),
            paths.root.join("bin").join(binary_name),
        ]
    };
    resolutions.extend(candidates.into_iter().filter(|path| path.exists()).map(path_resolution));
    resolutions
}

fn find_existing_hermes(app: &AppHandle, paths: &HermesPaths, process: &ResolvedHermesProcess) -> HermesCommandResolution {
    if process.command != HERMES_DEFAULT_COMMAND {
        return HermesCommandResolution {
            command: process.command.clone(),
            args_prefix: Vec::new(),
            python_path_entries: Vec::new(),
            installed: true,
            install_path: None,
        };
    }

    for resolution in app_owned_hermes_resolutions(paths)
        .into_iter()
        .chain(bundled_hermes_resolutions(app))
    {
        return resolution;
    }

    find_existing_hermes_from_paths(paths, process)
}

fn find_existing_hermes_from_paths(paths: &HermesPaths, process: &ResolvedHermesProcess) -> HermesCommandResolution {
    if process.command != HERMES_DEFAULT_COMMAND {
        return HermesCommandResolution {
            command: process.command.clone(),
            args_prefix: Vec::new(),
            python_path_entries: Vec::new(),
            installed: true,
            install_path: None,
        };
    }

    for resolution in app_owned_hermes_resolutions(paths) {
        return resolution;
    }

    HermesCommandResolution {
        command: process.command.clone(),
        args_prefix: Vec::new(),
        python_path_entries: Vec::new(),
        installed: false,
        install_path: None,
    }
}

fn run_install_command(mut command: Command) -> Result<(), String> {
    let output = command.output().map_err(|err| format!("Hermes 自动安装失败：{err}"))?;
    if output.status.success() {
        return Ok(());
    }

    let stderr = String::from_utf8_lossy(&output.stderr)
        .replace('\n', " ")
        .chars()
        .take(600)
        .collect::<String>();
    let stdout = String::from_utf8_lossy(&output.stdout)
        .replace('\n', " ")
        .chars()
        .take(300)
        .collect::<String>();
    Err(format!(
        "Hermes 自动安装失败：{}{}",
        stderr,
        if stdout.is_empty() { String::new() } else { format!(" / {stdout}") }
    ))
}

fn install_app_owned_hermes(paths: &HermesPaths) -> Result<(), String> {
    ensure_hermes_dirs(paths)?;
    if cfg!(windows) {
        let script_path = paths.root.join("install-hermes.ps1");
        let script = path_text(&script_path).replace('\'', "''");
        let home = path_text(&paths.home).replace('\'', "''");
        let install_dir = path_text(&paths.home.join("hermes-agent")).replace('\'', "''");
        let mut command = Command::new("powershell.exe");
        command
            .args([
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                &format!(
                    "$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing -Uri '{}' -OutFile '{}'; & '{}' -HermesHome '{}' -InstallDir '{}' -SkipSetup",
                    HERMES_INSTALL_URL_WINDOWS,
                    script,
                    script,
                    home,
                    install_dir
                ),
            ])
            .current_dir(&paths.root)
            .stdin(Stdio::null());
        run_install_command(command)
    } else {
        let script_path = paths.root.join("install-hermes.sh");
        let script = path_text(&script_path).replace('\'', "'\\''");
        let home = path_text(&paths.home).replace('\'', "'\\''");
        let install_dir = path_text(&paths.home.join("hermes-agent")).replace('\'', "'\\''");
        let mut command = Command::new("sh");
        command
            .args([
                "-c",
                &format!(
                    "curl -fsSL '{}' -o '{}' && HERMES_HOME='{}' sh '{}' --dir '{}' --hermes-home '{}' --skip-setup",
                    HERMES_INSTALL_URL_UNIX,
                    script,
                    home,
                    script,
                    install_dir,
                    home
                ),
            ])
            .current_dir(&paths.root)
            .stdin(Stdio::null());
        run_install_command(command)
    }
}

fn ensure_hermes_available(
    app: &AppHandle,
    paths: &HermesPaths,
    process: &ResolvedHermesProcess,
) -> Result<HermesCommandResolution, String> {
    let existing = find_existing_hermes(app, paths, process);
    if existing.installed {
        return Ok(existing);
    }

    if process.command != HERMES_DEFAULT_COMMAND {
        return Ok(existing);
    }

    install_app_owned_hermes(paths)?;
    let installed = find_existing_hermes(app, paths, process);
    if installed.installed {
        Ok(installed)
    } else {
        Err("Hermes 自动安装完成后仍未找到可执行文件".into())
    }
}

#[cfg(unix)]
fn set_secure_dir(path: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(0o700)).map_err(|err| err.to_string())
}

#[cfg(not(unix))]
fn set_secure_dir(_path: &Path) -> Result<(), String> {
    Ok(())
}

#[cfg(unix)]
fn set_secure_file(path: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(0o600)).map_err(|err| err.to_string())
}

#[cfg(not(unix))]
fn set_secure_file(_path: &Path) -> Result<(), String> {
    Ok(())
}

fn write_secure_json(path: &Path, value: &Value) -> Result<(), String> {
    let text = serde_json::to_string_pretty(value).map_err(|err| err.to_string())?;
    fs::write(path, format!("{text}\n")).map_err(|err| err.to_string())?;
    set_secure_file(path)?;
    Ok(())
}

fn command_args_for_launch(resolved: &HermesCommandResolution, process: &ResolvedHermesProcess) -> Vec<String> {
    let mut command_args = resolved.args_prefix.clone();
    command_args.extend(process.args.clone());
    if process.force_replace
        && command_args.iter().any(|arg| arg.eq_ignore_ascii_case("gateway"))
        && command_args.iter().any(|arg| arg.eq_ignore_ascii_case("run"))
        && !command_args.iter().any(|arg| arg == "--replace")
    {
        command_args.push("--replace".into());
    }
    command_args
}

fn patch_config(mut config: Value, paths: &HermesPaths, process: &ResolvedHermesProcess) -> Value {
    if !config.is_object() {
        config = json!({});
    }
    let home = path_text(&paths.home);
    let root = path_text(&paths.root);
    let config_path = path_text(&paths.config);
    let api_server_key = HERMES_API_SERVER_KEY.to_string();

    let Some(root_object) = config.as_object_mut() else {
        return config;
    };
    let hermes = root_object.entry("hermes").or_insert_with(|| json!({}));
    if !hermes.is_object() {
        *hermes = json!({});
    }
    let Some(hermes_object) = hermes.as_object_mut() else {
        return config;
    };

    hermes_object.insert("homeDir".into(), json!(home));
    hermes_object.insert("baseUrl".into(), json!(process.api_base_url.clone()));
    hermes_object.insert("healthUrl".into(), json!(process.health_url.clone()));
    hermes_object.insert("command".into(), json!(process.command.clone()));
    hermes_object.insert("args".into(), json!(process.args.clone()));
    hermes_object.insert("apiKey".into(), json!(api_server_key.clone()));

    let env = hermes_object.entry("env").or_insert_with(|| json!({}));
    if !env.is_object() {
        *env = json!({});
    }
        if let Some(env_object) = env.as_object_mut() {
        env_object.insert("HERMES_HOME".into(), json!(path_text(&paths.home)));
        env_object.insert("HERMES_API_BASE_URL".into(), json!(process.api_base_url.clone()));
        env_object.insert("HERMES_HEALTH_URL".into(), json!(process.health_url.clone()));
        env_object.insert("HERMES_API_KEY".into(), json!(api_server_key));
        env_object.insert("HERMES_API_KEYS".into(), json!(HERMES_API_SERVER_KEY));
        env_object.insert("API_SERVER_ENABLED".into(), json!("true"));
        env_object.insert("API_SERVER_KEY".into(), json!(HERMES_API_SERVER_KEY));
        env_object.insert("API_SERVER_HOST".into(), json!("127.0.0.1"));
        env_object.insert("API_SERVER_MODEL_NAME".into(), json!("hermes-agent"));
        env_object.insert("GATEWAY_ALLOW_ALL_USERS".into(), json!("true"));
        if let Ok(parsed) = parse_http_url(&process.health_url) {
            env_object.insert("API_SERVER_PORT".into(), json!(parsed.port.to_string()));
        }
        env_object.insert("TSUKUYOMI_APP_HOME".into(), json!(root.clone()));
        env_object.insert("TSUKUYOMI_AGENT_HOME".into(), json!(root));
        env_object.insert("TSUKUYOMI_AGENT_CONFIG".into(), json!(config_path));
    }

    config
}

fn prepare_hermes_config(
    app: &AppHandle,
    config: Value,
    process: &ResolvedHermesProcess,
) -> Result<(HermesPaths, Value), String> {
    let paths = hermes_paths(app)?;
    ensure_hermes_dirs(&paths)?;
    let patched = patch_config(config, &paths, process);
    write_secure_json(&paths.config, &patched)?;
    write_secure_json(&paths.config_yaml, &patched)?;
    Ok((paths, patched))
}

fn snapshot(
    status: &str,
    message: &str,
    paths: &HermesPaths,
    process: &ResolvedHermesProcess,
    running: bool,
    available: bool,
    managed: bool,
    pid: Option<u32>,
) -> HermesSnapshot {
    let resolution = find_existing_hermes_from_paths(paths, process);
    let installed = resolution.installed;
    let install_path = resolution.install_path.map(|path| path_text(&path));
    HermesSnapshot {
        status: status.to_string(),
        message: message.to_string(),
        running,
        available,
        managed,
        pid,
        command: process.command.clone(),
        args: process.args.clone(),
        api_base_url: process.api_base_url.clone(),
        health_url: process.health_url.clone(),
        paths: paths.public(),
        install_status: if installed { "installed" } else { "missing" }.into(),
        installed,
        install_path,
    }
}

fn write_runtime_state(paths: &HermesPaths, snapshot: &HermesSnapshot) -> Result<(), String> {
    let value = json!({
        "status": snapshot.status.clone(),
        "message": snapshot.message.clone(),
        "running": snapshot.running,
        "available": snapshot.available,
        "managed": snapshot.managed,
        "pid": snapshot.pid,
        "updatedAt": chrono_like_now()
    });
    write_secure_json(&paths.state, &value)
}

fn chrono_like_now() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    match SystemTime::now().duration_since(UNIX_EPOCH) {
        Ok(duration) => format!("{}", duration.as_secs()),
        Err(_) => "0".to_string(),
    }
}

fn env_pairs(config: &Value, paths: &HermesPaths, process: &ResolvedHermesProcess) -> Vec<(String, String)> {
    let mut values = config
        .get("hermes")
        .and_then(|hermes| hermes.get("env"))
        .and_then(Value::as_object)
        .map(|env| {
            env.iter()
                .filter_map(|(key, value)| {
                    value
                        .as_str()
                        .map(|text| (key.to_string(), text.to_string()))
                        .or_else(|| Some((key.to_string(), value.to_string())))
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    values.push(("HERMES_HOME".into(), path_text(&paths.home)));
    values.push(("HERMES_API_BASE_URL".into(), process.api_base_url.clone()));
    values.push(("HERMES_HEALTH_URL".into(), process.health_url.clone()));
    values.push(("TSUKUYOMI_AGENT_HOME".into(), path_text(&paths.root)));
    values.push(("TSUKUYOMI_AGENT_CONFIG".into(), path_text(&paths.config)));
    values.push(("HERMES_API_KEY".into(), HERMES_API_SERVER_KEY.into()));
    values.push(("HERMES_API_KEYS".into(), HERMES_API_SERVER_KEY.into()));
    values.push(("HERMES_AGENT_CONFIG".into(), path_text(&paths.config)));
    values.push(("API_SERVER_ENABLED".into(), "true".into()));
    values.push(("API_SERVER_KEY".into(), HERMES_API_SERVER_KEY.into()));
    values.push(("API_SERVER_HOST".into(), "127.0.0.1".into()));
    values.push(("API_SERVER_MODEL_NAME".into(), "hermes-agent".into()));
    values.push(("GATEWAY_ALLOW_ALL_USERS".into(), "true".into()));
    values.push(("HERMES_ACCEPT_HOOKS".into(), "1".into()));
    if let Ok(parsed) = parse_http_url(&process.health_url) {
        values.push(("API_SERVER_PORT".into(), parsed.port.to_string()));
    }
    values
}

fn apply_python_path(command: &mut Command, extra_entries: &[PathBuf]) {
    if extra_entries.is_empty() {
        return;
    }
    let separator = if cfg!(windows) { ";" } else { ":" };
    let mut entries = extra_entries
        .iter()
        .map(|path| path_text(path))
        .filter(|path| !path.is_empty())
        .collect::<Vec<_>>();
    if let Some(existing) = std::env::var_os("PYTHONPATH").and_then(|value| value.into_string().ok()) {
        if !existing.is_empty() {
            entries.push(existing);
        }
    }
    command.env("PYTHONPATH", entries.join(separator));
}

fn log_file(path: &Path) -> Result<fs::File, String> {
    fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|err| err.to_string())
}

struct ParsedHttpUrl {
    host: String,
    port: u16,
    path: String,
}

fn parse_http_url(url: &str) -> Result<ParsedHttpUrl, String> {
    let trimmed = url.trim();
    let rest = trimmed
        .strip_prefix("http://")
        .ok_or_else(|| "Hermes 本地桥接仅支持 http://127.0.0.1 或 http://localhost".to_string())?;
    if rest.contains('@') {
        return Err("Hermes 本地桥接不允许 URL 用户信息".into());
    }
    let (authority, path) = match rest.split_once('/') {
        Some((left, right)) => (left, format!("/{right}")),
        None => (rest, "/".to_string()),
    };
    let (host, port) = if authority.starts_with('[') {
        return Err("Hermes 本地桥接暂不支持 IPv6 URL".into());
    } else if let Some((host, port_text)) = authority.rsplit_once(':') {
        let port = port_text.parse::<u16>().map_err(|_| "Hermes URL 端口无效".to_string())?;
        (host.to_string(), port)
    } else {
        (authority.to_string(), 80)
    };

    let host_lower = host.to_lowercase();
    if host_lower != "127.0.0.1" && host_lower != "localhost" {
        return Err("Hermes 本地桥接只允许访问 localhost/127.0.0.1".into());
    }

    Ok(ParsedHttpUrl { host, port, path })
}

fn local_http_reachable(url: &str) -> bool {
    let Ok(parsed) = parse_http_url(url) else {
        return false;
    };
    let Ok(mut addrs) = (parsed.host.as_str(), parsed.port).to_socket_addrs() else {
        return false;
    };
    addrs.any(|addr| TcpStream::connect_timeout(&addr, Duration::from_millis(600)).is_ok())
}

fn hermes_io_error(context: &str, err: std::io::Error) -> String {
    if matches!(err.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) {
        return format!("{context}超时：Hermes Agent 仍在处理，请稍后重试或检查后台日志。");
    }
    format!("{context}失败：{err}")
}

fn combine_url(base_url: &str, path: &str) -> String {
    format!(
        "{}/{}",
        base_url.trim_end_matches('/'),
        path.trim_start_matches('/')
    )
}

fn decode_chunked(mut body: &[u8]) -> Result<Vec<u8>, String> {
    let mut decoded = Vec::new();
    loop {
        let Some(line_end) = body.windows(2).position(|window| window == b"\r\n") else {
            return Err("Hermes chunked response malformed".into());
        };
        let size_line = String::from_utf8_lossy(&body[..line_end]);
        let size_text = size_line.split(';').next().unwrap_or("").trim();
        let size = usize::from_str_radix(size_text, 16)
            .map_err(|_| "Hermes chunked response size malformed".to_string())?;
        body = &body[line_end + 2..];
        if size == 0 {
            break;
        }
        if body.len() < size + 2 {
            return Err("Hermes chunked response truncated".into());
        }
        decoded.extend_from_slice(&body[..size]);
        body = &body[size + 2..];
    }
    Ok(decoded)
}

fn parse_http_response(raw: Vec<u8>) -> Result<Value, String> {
    let Some(header_end) = raw.windows(4).position(|window| window == b"\r\n\r\n") else {
        return Err("Hermes response missing headers".into());
    };
    let headers = String::from_utf8_lossy(&raw[..header_end]);
    let body = raw[header_end + 4..].to_vec();
    let status = headers
        .lines()
        .next()
        .and_then(|line| line.split_whitespace().nth(1))
        .and_then(|value| value.parse::<u16>().ok())
        .unwrap_or(0);
    let headers_lower = headers.to_lowercase();
    let body = if headers_lower.contains("transfer-encoding: chunked") {
        decode_chunked(&body)?
    } else {
        body
    };

    if !(200..300).contains(&status) {
        let detail = String::from_utf8_lossy(&body)
            .replace('\n', " ")
            .chars()
            .take(240)
            .collect::<String>();
        return Err(format!("Hermes HTTP {status}: {detail}"));
    }

    serde_json::from_slice(&body).map_err(|err| format!("Hermes JSON 解析失败：{err}"))
}

fn http_post_json(url: &str, body: &Value, extra_headers: &[(&str, &str)]) -> Result<Value, String> {
    let parsed = parse_http_url(url)?;
    let mut addrs = (parsed.host.as_str(), parsed.port)
        .to_socket_addrs()
        .map_err(|err| err.to_string())?;
    let addr = addrs
        .next()
        .ok_or_else(|| "Hermes 地址解析失败".to_string())?;
    let mut stream = TcpStream::connect_timeout(&addr, Duration::from_millis(HERMES_CONNECT_TIMEOUT_MS))
        .map_err(|err| format!("Hermes 连接失败：{err}"))?;
    let request_timeout = Some(Duration::from_millis(HERMES_REQUEST_TIMEOUT_MS));
    stream.set_read_timeout(request_timeout).map_err(|err| err.to_string())?;
    stream.set_write_timeout(request_timeout).map_err(|err| err.to_string())?;

    let body_bytes = serde_json::to_vec(body).map_err(|err| err.to_string())?;
    let header_text = extra_headers
        .iter()
        .map(|(key, value)| format!("{key}: {value}\r\n"))
        .collect::<String>();
    let request = format!(
        "POST {} HTTP/1.1\r\nHost: {}:{}\r\nContent-Type: application/json\r\nAccept: application/json\r\n{}Connection: close\r\nContent-Length: {}\r\n\r\n",
        parsed.path,
        parsed.host,
        parsed.port,
        header_text,
        body_bytes.len()
    );
    stream
        .write_all(request.as_bytes())
        .map_err(|err| hermes_io_error("Hermes 请求写入", err))?;
    stream
        .write_all(&body_bytes)
        .map_err(|err| hermes_io_error("Hermes 请求写入", err))?;
    stream.flush().map_err(|err| hermes_io_error("Hermes 请求发送", err))?;

    let mut raw = Vec::new();
    stream
        .read_to_end(&mut raw)
        .map_err(|err| hermes_io_error("Hermes 响应读取", err))?;
    parse_http_response(raw)
}

fn current_child_status(
    manager: &State<'_, HermesManager>,
) -> Result<(bool, bool, Option<u32>, String), String> {
    let mut guard = manager.child.lock().map_err(|err| err.to_string())?;
    if let Some(child) = guard.as_mut() {
        match child.try_wait().map_err(|err| err.to_string())? {
            Some(status) => {
                let success = status.success();
                *guard = None;
                Ok((
                    false,
                    false,
                    None,
                    if success {
                        "Hermes 已停止".into()
                    } else {
                        format!("Hermes 已退出：{status}")
                    },
                ))
            }
            None => Ok((true, true, Some(child.id()), "Hermes 进程正在运行".into())),
        }
    } else {
        Ok((false, false, None, "Hermes 进程未由本应用管理".into()))
    }
}

fn stop_managed_hermes_process(manager: &State<'_, HermesManager>) -> Result<bool, String> {
    let mut guard = manager.child.lock().map_err(|err| err.to_string())?;
    if let Some(mut child) = guard.take() {
        let _ = child.kill();
        let _ = child.wait();
        return Ok(true);
    }
    Ok(false)
}

#[tauri::command]
fn hermes_prepare(
    app: AppHandle,
    config: Value,
    process: Option<HermesProcessOptions>,
) -> Result<HermesSnapshot, String> {
    let process = ResolvedHermesProcess::from_options(process);
    let (paths, _) = prepare_hermes_config(&app, config, &process)?;
    let available = local_http_reachable(&process.health_url);
    let snapshot = snapshot(
        if available { "running" } else { "prepared" },
        if available {
            "Hermes 已可访问，配置已同步"
        } else {
            "Hermes 配置已写入；如本机缺少 Hermes，应用会在启动 agent 时自动安装"
        },
        &paths,
        &process,
        available,
        available,
        false,
        None,
    );
    write_runtime_state(&paths, &snapshot)?;
    Ok(snapshot)
}

#[tauri::command]
fn hermes_status(
    app: AppHandle,
    manager: State<'_, HermesManager>,
    process: Option<HermesProcessOptions>,
) -> Result<HermesSnapshot, String> {
    let process = ResolvedHermesProcess::from_options(process);
    let paths = hermes_paths(&app)?;
    let (child_running, managed, pid, child_message) = current_child_status(&manager)?;
    let available = local_http_reachable(&process.health_url);
    let installed = find_existing_hermes(&app, &paths, &process).installed;
    let running = child_running || available;
    let status = if available {
        "running"
    } else if child_running {
        "starting"
    } else if !installed {
        "missing"
    } else {
        "idle"
    };
    let message = if available {
        "Hermes 本地服务可访问"
    } else if child_running {
        "Hermes 进程已启动，服务还在准备中"
    } else if !installed {
        "Hermes 将在首次 agent 任务或应用启动时自动安装"
    } else {
        &child_message
    };
    let snapshot = snapshot(status, message, &paths, &process, running, available, managed, pid);
    if paths.root.exists() {
        let _ = write_runtime_state(&paths, &snapshot);
    }
    Ok(snapshot)
}

#[tauri::command]
fn hermes_start(
    app: AppHandle,
    manager: State<'_, HermesManager>,
    config: Value,
    process: Option<HermesProcessOptions>,
) -> Result<HermesSnapshot, String> {
    let process = ResolvedHermesProcess::from_options(process);
    let (paths, patched_config) = prepare_hermes_config(&app, config, &process)?;

    if local_http_reachable(&process.health_url) && !process.force_replace {
        let snapshot = snapshot(
            "running",
            "Hermes 已经可访问",
            &paths,
            &process,
            true,
            true,
            false,
            None,
        );
        write_runtime_state(&paths, &snapshot)?;
        return Ok(snapshot);
    }

    {
        let mut guard = manager.child.lock().map_err(|err| err.to_string())?;
        if let Some(child) = guard.as_mut() {
            if child.try_wait().map_err(|err| err.to_string())?.is_none() && !process.force_replace {
                let snapshot = snapshot(
                    "starting",
                    "Hermes 进程已经启动",
                    &paths,
                    &process,
                    true,
                    false,
                    true,
            Some(child.id()),
                );
                write_runtime_state(&paths, &snapshot)?;
                return Ok(snapshot);
            }
            if process.force_replace {
                let _ = child.kill();
                let _ = child.wait();
            }
            *guard = None;
        }
    }

    let resolved = ensure_hermes_available(&app, &paths, &process)?;
    let command_args = command_args_for_launch(&resolved, &process);
    let stdout = log_file(&paths.logs.join("hermes-stdout.log"))?;
    let stderr = log_file(&paths.logs.join("hermes-stderr.log"))?;
    let mut command = Command::new(&resolved.command);
    command
        .args(&command_args)
        .current_dir(&paths.root)
        .stdin(Stdio::null())
        .stdout(Stdio::from(stdout))
        .stderr(Stdio::from(stderr));
    for (key, value) in env_pairs(&patched_config, &paths, &process) {
        command.env(key, value);
    }
    apply_python_path(&mut command, &resolved.python_path_entries);

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }

    let child = command
        .spawn()
        .map_err(|err| format!("Hermes 启动失败：{err}"))?;
    let pid = child.id();
    {
        let mut guard = manager.child.lock().map_err(|err| err.to_string())?;
        *guard = Some(child);
    }

    let available = local_http_reachable(&process.health_url);
    let snapshot = snapshot(
        if available { "running" } else { "starting" },
        if available {
            "Hermes 已启动并可访问"
        } else {
            "Hermes 进程已启动，等待服务就绪"
        },
        &paths,
        &process,
        true,
        available,
        true,
        Some(pid),
    );
    write_runtime_state(&paths, &snapshot)?;
    Ok(snapshot)
}

#[tauri::command]
fn hermes_stop(
    app: AppHandle,
    manager: State<'_, HermesManager>,
    process: Option<HermesProcessOptions>,
) -> Result<HermesSnapshot, String> {
    let process = ResolvedHermesProcess::from_options(process);
    let paths = hermes_paths(&app)?;
    let mut stopped = false;
    {
        let mut guard = manager.child.lock().map_err(|err| err.to_string())?;
        if let Some(mut child) = guard.take() {
            stopped = true;
            let _ = child.kill();
            let _ = child.wait();
        }
    }
    let available = local_http_reachable(&process.health_url);
    let snapshot = snapshot(
        if available { "running" } else { "idle" },
        if stopped {
            if available {
                "已停止本应用启动的 Hermes 进程，但仍检测到外部 Hermes 服务"
            } else {
                "Hermes 已停止"
            }
        } else if available {
            "未找到本应用管理的 Hermes 进程，但检测到外部 Hermes 服务"
        } else {
            "Hermes 未运行"
        },
        &paths,
        &process,
        available,
        available,
        false,
        None,
    );
    if paths.root.exists() {
        let _ = write_runtime_state(&paths, &snapshot);
    }
    Ok(snapshot)
}

#[tauri::command]
fn hermes_cleanup(
    app: AppHandle,
    manager: State<'_, HermesManager>,
    process: Option<HermesProcessOptions>,
    remove_data: Option<bool>,
) -> Result<HermesSnapshot, String> {
    let process = ResolvedHermesProcess::from_options(process);
    let paths = hermes_paths(&app)?;
    let _ = hermes_stop(app, manager, Some(HermesProcessOptions {
        command: Some(process.command.clone()),
        args: Some(process.args.clone()),
        api_base_url: Some(process.api_base_url.clone()),
        health_url: Some(process.health_url.clone()),
        force_replace: Some(process.force_replace),
    }));
    if remove_data.unwrap_or(true) && paths.root.exists() {
        fs::remove_dir_all(&paths.root).map_err(|err| err.to_string())?;
    }
    Ok(snapshot(
        "idle",
        "Hermes 应用数据已清理",
        &paths,
        &process,
        false,
        false,
        false,
        None,
    ))
}

#[tauri::command]
fn hermes_update(
    app: AppHandle,
    manager: State<'_, HermesManager>,
    config: Value,
    process: Option<HermesProcessOptions>,
) -> Result<HermesSnapshot, String> {
    let process = ResolvedHermesProcess::from_options(process);
    let (paths, _) = prepare_hermes_config(&app, config, &process)?;
    let stopped = stop_managed_hermes_process(&manager)?;
    install_app_owned_hermes(&paths)?;
    let resolved = find_existing_hermes(&app, &paths, &process);
    if !resolved.installed {
        return Err("Hermes 更新完成后仍未找到可执行文件".into());
    }
    let available = local_http_reachable(&process.health_url);
    let snapshot = snapshot(
        if available { "running" } else { "prepared" },
        if stopped {
            if available {
                "Hermes 已更新到最新版本，外部服务仍可访问"
            } else {
                "Hermes 已更新到最新版本，请重新启动智能体后台"
            }
        } else if available {
            "Hermes 已更新到最新版本，服务可访问"
        } else {
            "Hermes 已更新到最新版本"
        },
        &paths,
        &process,
        available,
        available,
        false,
        None,
    );
    write_runtime_state(&paths, &snapshot)?;
    Ok(snapshot)
}

#[tauri::command]
fn hermes_request(
    process: Option<HermesProcessOptions>,
    path: String,
    body: Value,
) -> Result<Value, String> {
    let process = ResolvedHermesProcess::from_options(process);
    let url = combine_url(&process.api_base_url, &path);
    let authorization = format!("Bearer {HERMES_API_SERVER_KEY}");
    http_post_json(
        &url,
        &body,
        &[
            ("Authorization", authorization.as_str()),
            ("X-API-Key", HERMES_API_SERVER_KEY),
        ],
    )
}

fn default_pet_position(app: &AppHandle) -> (f64, f64) {
    let Some(monitor) = app.primary_monitor().ok().flatten() else {
        return (PET_WINDOW_MARGIN, PET_WINDOW_MARGIN);
    };

    let scale_factor = monitor.scale_factor().max(1.0);
    let work_area = monitor.work_area();
    let work_x = work_area.position.x as f64 / scale_factor;
    let work_y = work_area.position.y as f64 / scale_factor;
    let work_width = work_area.size.width as f64 / scale_factor;
    let work_height = work_area.size.height as f64 / scale_factor;

    let x = work_x + (work_width - PET_WINDOW_WIDTH - PET_WINDOW_MARGIN).max(PET_WINDOW_MARGIN);
    let y = work_y + (work_height - PET_WINDOW_HEIGHT - PET_WINDOW_MARGIN).max(PET_WINDOW_MARGIN);
    (x, y)
}

fn configure_pet_window(window: &WebviewWindow) {
    let _ = window.set_decorations(false);
    let _ = window.set_shadow(false);
    let _ = window.set_always_on_top(true);
    let _ = window.set_visible_on_all_workspaces(true);
    let _ = window.set_skip_taskbar(true);
    let _ = window.set_resizable(false);
    let _ = window.set_maximizable(false);
    let _ = window.set_minimizable(false);
    let _ = window.set_title(PET_WINDOW_TITLE);
    let _ = window.set_background_color(Some(Color(0, 0, 0, 0)));
}

#[tauri::command]
async fn open_desktop_pet(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(PET_WINDOW_LABEL) {
        configure_pet_window(&window);
        window.unminimize().map_err(|err| err.to_string())?;
        window.show().map_err(|err| err.to_string())?;
        window.set_focus().map_err(|err| err.to_string())?;
        return Ok(());
    }

    let (x, y) = default_pet_position(&app);
    let window = WebviewWindowBuilder::new(
        &app,
        PET_WINDOW_LABEL,
        WebviewUrl::App("index.html#/pet".into()),
    )
    .title(PET_WINDOW_TITLE)
    .inner_size(PET_WINDOW_WIDTH, PET_WINDOW_HEIGHT)
    .position(x, y)
    .prevent_overflow()
    .decorations(false)
    .transparent(true)
    .background_color(Color(0, 0, 0, 0))
    .resizable(false)
    .maximizable(false)
    .minimizable(false)
    .skip_taskbar(true)
    .always_on_top(true)
    .visible_on_all_workspaces(true)
    .shadow(false)
    .focused(true)
    .visible(true)
    .disable_drag_drop_handler()
    .build()
    .map_err(|err| err.to_string())?;

    configure_pet_window(&window);
    window.show().map_err(|err| err.to_string())?;
    window.set_focus().map_err(|err| err.to_string())?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(HermesManager::new())
        .invoke_handler(tauri::generate_handler![
            open_desktop_pet,
            hermes_prepare,
            hermes_status,
            hermes_start,
            hermes_stop,
            hermes_cleanup,
            hermes_update,
            hermes_request
        ])
        .run(tauri::generate_context!())
        .expect("error while running Tsukuyomi Space app");
}
