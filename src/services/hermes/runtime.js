import { reactive } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { buildTsukuyomiAgentConfig, redactConfig } from './config';
import { classifyTask, explainRoute, shouldUseHermes } from './routing';
import { readJson, writeJson } from '../room/roomStorage';
import { buildSoulSafetyProfile, loadSoulSettings } from '../room/yachiyoSoul';

export const HERMES_SETTINGS_KEY = 'roomHermesSettings';

export const DEFAULT_HERMES_SETTINGS = {
  enabled: true,
  autoStart: true,
  autoStop: true,
  fallbackEnabled: true,
  installMode: 'app-owned',
  command: 'hermes',
  args: 'gateway run --replace',
  apiBaseUrl: 'http://127.0.0.1:8642/v1',
  healthUrl: 'http://127.0.0.1:8642/health',
  agentModel: 'hermes-agent'
};

export const hermesState = reactive({
  ...DEFAULT_HERMES_SETTINGS,
  supported: false,
  available: false,
  running: false,
  status: 'idle',
  message: 'Hermes 未检测',
  paths: {},
  configPreview: '',
  installStatus: 'unknown',
  installed: false,
  installPath: '',
  lastSyncedAt: '',
  lastCheckedAt: '',
  lastError: ''
});

function trimText(value) {
  return String(value ?? '').trim();
}

function usableModelName(value) {
  const text = trimText(value);
  if (!text || /^[./\\]+$/.test(text)) return false;
  return !['auto', 'default', 'none', 'null', 'undefined'].includes(text.toLowerCase());
}

function toBoolean(value, fallback = false) {
  if (value == null) return fallback;
  return value === true || value === 'true' || value === 1 || value === '1';
}

export function isDesktopRuntime() {
  return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);
}

export function splitCommandArgs(value) {
  if (Array.isArray(value)) return value.map((item) => trimText(item)).filter(Boolean);
  const text = trimText(value);
  if (!text) return ['gateway', 'run', '--replace'];
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return splitCommandArgs(parsed);
    } catch (_) {
      // Fall through to shell-like splitting.
    }
  }

  const args = [];
  let current = '';
  let quote = '';
  let escaped = false;
  for (const char of text) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    if (char === '\\') {
      escaped = true;
      continue;
    }
    if (quote) {
      if (char === quote) {
        quote = '';
      } else {
        current += char;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (/\s/.test(char)) {
      if (current) {
        args.push(current);
        current = '';
      }
      continue;
    }
    current += char;
  }
  if (current) args.push(current);
  if (!args.length || args.join(' ').toLowerCase() === 'gateway' || args.join(' ').toLowerCase() === 'gateway run') {
    return ['gateway', 'run', '--replace'];
  }
  if (args.length === 1 && args[0].toLowerCase() === 'serve') return ['gateway', 'run', '--replace'];
  return args;
}

export function normalizeHermesSettings(input = {}) {
  const settings = { ...DEFAULT_HERMES_SETTINGS, ...(input || {}) };
  return {
    enabled: toBoolean(settings.enabled, DEFAULT_HERMES_SETTINGS.enabled),
    autoStart: toBoolean(settings.autoStart, DEFAULT_HERMES_SETTINGS.autoStart),
    autoStop: toBoolean(settings.autoStop, DEFAULT_HERMES_SETTINGS.autoStop),
    fallbackEnabled: toBoolean(settings.fallbackEnabled, DEFAULT_HERMES_SETTINGS.fallbackEnabled),
    installMode: trimText(settings.installMode) || DEFAULT_HERMES_SETTINGS.installMode,
    command: trimText(settings.command) || DEFAULT_HERMES_SETTINGS.command,
    args: Array.isArray(settings.args) ? splitCommandArgs(settings.args).join(' ') : trimText(settings.args) || DEFAULT_HERMES_SETTINGS.args,
    apiBaseUrl: trimText(settings.apiBaseUrl || settings.baseUrl) || DEFAULT_HERMES_SETTINGS.apiBaseUrl,
    healthUrl: trimText(settings.healthUrl) || DEFAULT_HERMES_SETTINGS.healthUrl,
    agentModel: usableModelName(settings.agentModel) ? trimText(settings.agentModel) : DEFAULT_HERMES_SETTINGS.agentModel
  };
}

export function loadHermesSettings() {
  const settings = normalizeHermesSettings(readJson(HERMES_SETTINGS_KEY, DEFAULT_HERMES_SETTINGS));
  Object.assign(hermesState, settings, { supported: isDesktopRuntime() });
  return settings;
}

export function saveHermesSettings(next = {}) {
  const settings = normalizeHermesSettings({ ...loadHermesSettings(), ...next });
  writeJson(HERMES_SETTINGS_KEY, settings);
  Object.assign(hermesState, settings, { supported: isDesktopRuntime() });
  return settings;
}

function serverMemoryAvailable() {
  return Boolean(localStorage.getItem('tsukuyomi_token') && readJson('tsukuyomi_user', null)?.id);
}

export function buildHermesConfig(settings = loadHermesSettings()) {
  const normalized = normalizeHermesSettings(settings);
  return buildTsukuyomiAgentConfig({
    roomLLMSettings: readJson('roomLLMSettings', {}),
    roomTTSSettings: readJson('roomTTSSettings', {}),
    roomMemorySettings: readJson('roomMemorySettings', { enabled: true }),
    roomSoulSettings: readJson('roomSoulSettings', loadSoulSettings()),
    runtime: {
      appHome: 'tsukuyomi-space-app',
      homeDir: '',
      baseUrl: normalized.apiBaseUrl,
      healthUrl: normalized.healthUrl,
      installMode: normalized.installMode,
      command: normalized.command,
      args: splitCommandArgs(normalized.args),
      hermesEnabled: normalized.enabled,
      autoStart: normalized.autoStart,
      autoStop: normalized.autoStop,
      fallbackEnabled: normalized.fallbackEnabled,
      agentMode: 'hybrid',
      memoryBackend: 'app-managed',
      memoryScope: 'current-user',
      serverMemoryAvailable: serverMemoryAvailable()
    }
  });
}

function processOptions(settings = loadHermesSettings(), options = {}) {
  const normalized = normalizeHermesSettings(settings);
  return {
    command: normalized.command,
    args: splitCommandArgs(normalized.args),
    apiBaseUrl: normalized.apiBaseUrl,
    healthUrl: normalized.healthUrl,
    forceReplace: Boolean(options.forceReplace)
  };
}

function applySnapshot(snapshot = {}, settings = loadHermesSettings()) {
  Object.assign(hermesState, settings, {
    supported: isDesktopRuntime(),
    available: Boolean(snapshot.available ?? snapshot.running),
    running: Boolean(snapshot.running),
    status: snapshot.status || 'idle',
    message: snapshot.message || '',
    paths: snapshot.paths || hermesState.paths || {},
    installStatus: snapshot.installStatus || snapshot.install_status || hermesState.installStatus || 'unknown',
    installed: Boolean(snapshot.installed),
    installPath: snapshot.installPath || snapshot.install_path || hermesState.installPath || '',
    lastCheckedAt: new Date().toISOString(),
    lastError: snapshot.error || ''
  });
  if (snapshot.config) {
    hermesState.configPreview = JSON.stringify(redactConfig(snapshot.config), null, 2);
  }
  return snapshot;
}

function unsupportedSnapshot() {
  const settings = loadHermesSettings();
  Object.assign(hermesState, settings, {
    supported: false,
    available: false,
    running: false,
    status: 'unsupported',
    message: '当前平台不支持内置 Hermes 进程，应用会保留前端直连能力。',
    installStatus: 'unsupported',
    installed: false,
    lastCheckedAt: new Date().toISOString()
  });
  return { supported: false, running: false, status: 'unsupported' };
}

export async function refreshHermesStatus(settings = loadHermesSettings()) {
  if (!isDesktopRuntime()) return unsupportedSnapshot();
  const normalized = normalizeHermesSettings(settings);
  try {
    const snapshot = await invoke('hermes_status', { process: processOptions(normalized) });
    return applySnapshot(snapshot, normalized);
  } catch (error) {
    Object.assign(hermesState, normalized, {
      supported: true,
      available: false,
      running: false,
      status: 'error',
      message: error?.message || String(error),
      installStatus: 'error',
      installed: false,
      lastCheckedAt: new Date().toISOString(),
      lastError: error?.message || String(error)
    });
    return { status: 'error', error: error?.message || String(error) };
  }
}

export async function syncHermesRuntime(settings = loadHermesSettings()) {
  if (!isDesktopRuntime()) return unsupportedSnapshot();
  const normalized = saveHermesSettings(settings);
  const config = buildHermesConfig(normalized);
  hermesState.configPreview = JSON.stringify(redactConfig(config), null, 2);
  const snapshot = await invoke('hermes_prepare', {
    config,
    process: processOptions(normalized)
  });
  hermesState.lastSyncedAt = new Date().toISOString();
  return applySnapshot({ ...snapshot, config }, normalized);
}

export async function startHermesRuntime(settings = loadHermesSettings(), options = {}) {
  if (!isDesktopRuntime()) return unsupportedSnapshot();
  const normalized = saveHermesSettings(settings);
  if (!normalized.enabled) {
    Object.assign(hermesState, normalized, {
      status: 'disabled',
      running: false,
      available: false,
      installStatus: hermesState.installStatus,
      installed: Boolean(hermesState.installed),
      message: 'Hermes 已关闭，聊天将使用前端直连路径。'
    });
    return { status: 'disabled', running: false };
  }
  const config = buildHermesConfig(normalized);
  hermesState.configPreview = JSON.stringify(redactConfig(config), null, 2);
  const snapshot = await invoke('hermes_start', {
    config,
    process: processOptions(normalized, options)
  });
  hermesState.lastSyncedAt = new Date().toISOString();
  return applySnapshot({ ...snapshot, config }, normalized);
}

export async function stopHermesRuntime(settings = loadHermesSettings()) {
  if (!isDesktopRuntime()) return unsupportedSnapshot();
  const normalized = normalizeHermesSettings(settings);
  const snapshot = await invoke('hermes_stop', { process: processOptions(normalized) });
  return applySnapshot(snapshot, normalized);
}

export async function cleanupHermesRuntime(settings = loadHermesSettings()) {
  if (!isDesktopRuntime()) return unsupportedSnapshot();
  const normalized = normalizeHermesSettings(settings);
  const snapshot = await invoke('hermes_cleanup', { process: processOptions(normalized), removeData: true });
  return applySnapshot(snapshot, normalized);
}

export async function updateHermesRuntime(settings = loadHermesSettings()) {
  if (!isDesktopRuntime()) return unsupportedSnapshot();
  const normalized = saveHermesSettings(settings);
  const config = buildHermesConfig(normalized);
  hermesState.configPreview = JSON.stringify(redactConfig(config), null, 2);
  const snapshot = await invoke('hermes_update', {
    config,
    process: processOptions(normalized, { forceReplace: true })
  });
  hermesState.lastSyncedAt = new Date().toISOString();
  const applied = applySnapshot({ ...snapshot, config }, normalized);
  if (normalized.autoStart) {
    const started = await startHermesRuntime(normalized, { forceReplace: true });
    if (started.available) return started;
    return waitForHermesRuntime(normalized, { snapshot: started, attempts: 12, intervalMs: 800 });
  }
  return applied;
}

export async function ensureHermesRuntime(settings = loadHermesSettings()) {
  const normalized = normalizeHermesSettings(settings);
  if (!normalized.enabled) return { status: 'disabled', running: false };
  const status = await refreshHermesStatus(normalized);
  if (status.available) return status;
  if (status.running) {
    return waitForHermesRuntime(normalized, { snapshot: status, attempts: 6, intervalMs: 800 });
  }
  if (!normalized.autoStart) return status;
  const started = await startHermesRuntime(normalized);
  if (started.available) return started;
  if (started.running) {
    return waitForHermesRuntime(normalized, { snapshot: started, attempts: 10, intervalMs: 800 });
  }
  return started;
}

export async function waitForHermesRuntime(settings = loadHermesSettings(), options = {}) {
  if (!isDesktopRuntime()) return unsupportedSnapshot();
  const normalized = normalizeHermesSettings(settings);
  const attempts = Number(options.attempts ?? 10);
  const intervalMs = Number(options.intervalMs ?? 800);
  let snapshot = options.snapshot || null;

  for (let index = 0; index < attempts; index += 1) {
    if (!snapshot || index > 0) {
      snapshot = await refreshHermesStatus(normalized);
    }
    if (snapshot.available) return snapshot;
    if (!snapshot.running && snapshot.status !== 'starting') return snapshot;
    await new Promise((resolve) => window.setTimeout(resolve, intervalMs));
  }

  return snapshot || refreshHermesStatus(normalized);
}

function hermesEndpoint(baseUrl, path) {
  const base = String(baseUrl || DEFAULT_HERMES_SETTINGS.apiBaseUrl).replace(/\/+$/, '');
  const suffix = String(path || '').replace(/^\/+/, '');
  return `${base}/${suffix}`;
}

function normalizeHermesChatInput(value) {
  if (Array.isArray(value)) {
    return value.map((block) => block?.text || block?.content || '').filter(Boolean).join('\n');
  }
  return String(value || '');
}

function pickHermesReply(data) {
  if (Array.isArray(data?.content)) {
    return data.content.filter(block => block?.type === 'text').map(block => block.text || '').join('\n').trim();
  }
  return data?.choices?.[0]?.message?.content
    || data?.choices?.[0]?.text
    || data?.message?.content
    || data?.reply
    || data?.data?.reply
    || '';
}

function buildHermesSystemPrompt({ roomContext = '', route = 'agent', safetyProfile = buildSoulSafetyProfile() } = {}) {
  const dataAllowlist = safetyProfile.dataAccess.map((item) => `${item.id}(${item.label})`).join(', ') || 'none';
  const computerAllowlist = safetyProfile.computerControl.allowlist.map((item) => `${item.id}(${item.label})`).join(', ') || 'none';
  return [
    '你是 Hermes Agent，负责 Tsukuyomi Space App 的复杂代理任务。',
    '日常寒暄和简单问答由前端处理；你只需要处理需要规划、工具、搜索、视觉、文件或多步推理的任务。',
    '回答保持月见八千代的温柔、清澈和克制，不输出内部推理，不暴露 API Key、token 或配置文件路径。',
    '如果上下文里包含长期记忆、角色知识或图片信息，只把它们当作背景，不要机械复述。',
    `用户数据访问白名单：${dataAllowlist}。白名单外的数据一律不可请求、推断、导出或上传。`,
    `电脑操控能力：${safetyProfile.computerControl.enabled ? '已开启' : '已关闭'}。允许动作白名单：${computerAllowlist}。禁止执行 shell、任意文件读写、钥匙串/凭据读取、剪贴板读取、屏幕抓取和白名单外自动化。`,
    `明确拒绝项：${safetyProfile.denied.join('；')}。`,
    route ? `当前路由：${route}` : '',
    roomContext ? `房间上下文：\n${roomContext}` : ''
  ].filter(Boolean).join('\n\n');
}

function buildHermesMessages({ message, conversation = [], image, roomContext, safetyProfile }) {
  const prompt = buildHermesSystemPrompt({ roomContext, route: 'agent', safetyProfile });
  const history = Array.isArray(conversation)
    ? conversation.filter(item => item && ['user', 'assistant'].includes(item.role)).slice(-8)
    : [];
  const userText = String(message || (image ? '请分析这张图片。' : '')).trim();
  const userContent = image?.dataUrl
    ? [
      { type: 'text', text: userText || '请分析这张图片。' },
      { type: 'image_url', image_url: { url: image.dataUrl } }
    ]
    : userText;
  return [
    { role: 'system', content: prompt },
    ...history.map(item => ({ role: item.role, content: String(item.content || '') })),
    { role: 'user', content: userContent || '继续。' }
  ];
}

async function callHermesDirect(settings, body) {
  const response = await fetch(hermesEndpoint(settings.apiBaseUrl, 'chat/completions'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error?.message || data?.message || `Hermes ${response.status}`);
  return data;
}

async function invokeHermesRequest(settings, path, body) {
  return invoke('hermes_request', { process: processOptions(settings), path, body });
}

async function callHermesAgent(settings, body, payload = {}) {
  if (!isDesktopRuntime()) return callHermesDirect(settings, body);
  try {
    return await invokeHermesRequest(settings, 'chat/completions', body);
  } catch (completionError) {
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const system = messages.find((message) => message.role === 'system')?.content || '';
    const user = [...messages].reverse().find((message) => message.role === 'user')?.content || payload.message || '';
    const sessionBody = {
      message: normalizeHermesChatInput(user),
      system_prompt: normalizeHermesChatInput(system),
      messages,
      stream: false,
      metadata: body.metadata || {}
    };
    try {
      return await invokeHermesRequest(settings, 'chat', sessionBody);
    } catch (_) {
      throw completionError;
    }
  }
}

function isHermesProviderModelError(error) {
  const text = String(error?.message || error || '');
  return /supported API model names|invalid_request_error|passed\s+[.'"]|model.*(?:invalid|supported|empty|non-empty|required)/i.test(text);
}

function messageAsksForComputerControl(message) {
  return /(操控|控制|操作|打开|关闭|点击|移动|复制|粘贴|删除|运行|执行|终端|命令|shell|文件|文件夹|键盘|鼠标|窗口|应用|浏览器|截屏|截图|download|upload|execute|terminal|keyboard|mouse|window|browser|screenshot)/i.test(String(message || ''));
}

export async function requestHermesAgent(payload = {}) {
  const request = {
    message: payload.message,
    kind: payload.kind,
    intent: payload.intent,
    requiresTools: payload.requiresTools,
    requiresPlanning: payload.requiresPlanning,
    requiresWeb: payload.requiresWeb,
    requiresVision: payload.requiresVision,
    requiresFileAccess: payload.requiresFileAccess,
    requiresComputerControl: payload.requiresComputerControl,
    forceHermes: payload.forceHermes
  };
  const route = classifyTask(request);
  const soulSettings = payload.soulSettings || loadSoulSettings();
  const safetyProfile = buildSoulSafetyProfile(soulSettings);
  const needsComputerControl = Boolean(
    payload.requiresComputerControl
    || request.requiresFileAccess
    || messageAsksForComputerControl(payload.message)
  );
  if (needsComputerControl && !safetyProfile.computerControl.enabled) {
    return {
      used: false,
      route,
      reason: '电脑操控能力未开启。请在高级设置里开启，并确认白名单后再交给 Hermes。'
    };
  }
  if (!shouldUseHermes(request)) {
    return { used: false, route, reason: explainRoute(request) };
  }

  const settings = normalizeHermesSettings(payload.settings || loadHermesSettings());
  if (!settings.enabled) return { used: false, route, reason: 'Hermes disabled' };

  const status = await ensureHermesRuntime(settings).catch((error) => ({ status: 'error', error: error?.message || String(error) }));
  if (!status.available && !settings.fallbackEnabled) {
    throw new Error(status.error || 'Hermes 不可用，且未启用回退。');
  }
  if (!status.available) {
    return { used: false, route, reason: status.error || 'Hermes unavailable' };
  }

  const body = {
    model: settings.agentModel,
    messages: buildHermesMessages({ ...payload, safetyProfile }),
    temperature: 0.25,
    stream: false,
    metadata: {
      source: 'tsukuyomi-space-app',
      route,
      generatedAt: new Date().toISOString(),
      safety: safetyProfile
    }
  };

  let data;
  try {
    data = await callHermesAgent(settings, body, payload);
  } catch (error) {
    if (!isDesktopRuntime() || payload.retryAfterRuntimeReload === false || !isHermesProviderModelError(error)) {
      throw error;
    }

    await stopHermesRuntime(settings).catch(() => {});
    const restarted = await startHermesRuntime(settings, { forceReplace: true });
    await new Promise((resolve) => window.setTimeout(resolve, 1800));
    const ready = await waitForHermesRuntime(settings, { snapshot: restarted.available ? null : restarted, attempts: 12, intervalMs: 800 });
    if (!ready.available) throw error;
    data = await callHermesAgent(settings, body, { ...payload, retryAfterRuntimeReload: false });
  }
  const reply = pickHermesReply(data);
  if (!reply) throw new Error('Hermes 未返回可读文本');
  return { used: true, route, reply, data };
}
