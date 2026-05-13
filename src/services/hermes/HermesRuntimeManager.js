import {
  cleanupHermesRuntime,
  ensureHermesRuntime,
  hermesState,
  loadHermesSettings,
  normalizeHermesSettings,
  refreshHermesStatus,
  requestHermesAgent,
  startHermesRuntime,
  stopHermesRuntime,
  syncHermesRuntime,
  updateHermesRuntime,
  waitForHermesRuntime
} from './runtime';

const listeners = new Set();

function publicStatus(state = hermesState) {
  if (!state.supported) return 'unsupported';
  if (state.status === 'disabled' || state.enabled === false) return 'disabled';
  if (state.available) return 'ready';
  if (state.running || state.status === 'starting' || state.status === 'prepared') return 'preparing';
  if (state.status === 'error') return 'unavailable';
  return 'idle';
}

export function mapHermesStatus(state = hermesState) {
  const status = publicStatus(state);
  const labels = {
    unsupported: '当前平台不支持',
    disabled: '未启用',
    ready: '可用',
    preparing: '准备中',
    unavailable: '暂不可用',
    idle: '待准备'
  };
  return {
    status,
    label: labels[status] || labels.idle,
    available: Boolean(state.available),
    supported: Boolean(state.supported),
    running: Boolean(state.running),
    installed: Boolean(state.installed),
    message: state.message || state.lastError || '',
    technicalStatus: state.status || 'idle',
    lastError: state.lastError || ''
  };
}

function emitStatus(snapshot = mapHermesStatus()) {
  const mapped = {
    ...snapshot,
    mapped: mapHermesStatus()
  };
  listeners.forEach((listener) => {
    try {
      listener(mapped);
    } catch (_) {
      // Status listeners are best-effort UI hooks.
    }
  });
  return mapped;
}

async function withStatus(action) {
  try {
    const result = await action();
    return emitStatus(result);
  } catch (error) {
    emitStatus({ status: 'error', error: error?.message || String(error) });
    throw error;
  }
}

export const HermesRuntimeManager = {
  state: hermesState,

  onStatusChange(callback, options = {}) {
    if (typeof callback !== 'function') return () => {};
    listeners.add(callback);
    if (options.immediate !== false) callback({ mapped: mapHermesStatus() });
    return () => listeners.delete(callback);
  },

  getStatus(settings = loadHermesSettings()) {
    return withStatus(() => refreshHermesStatus(settings));
  },

  ensureReady(settings = loadHermesSettings()) {
    return withStatus(() => ensureHermesRuntime(settings));
  },

  sync(settings = loadHermesSettings()) {
    return withStatus(() => syncHermesRuntime(settings));
  },

  async request(payload = {}) {
    return withStatus(async () => {
      const settings = normalizeHermesSettings(payload.settings || loadHermesSettings());
      return requestHermesAgent({ ...payload, settings });
    });
  },

  async restart(settings = loadHermesSettings()) {
    return withStatus(async () => {
      const normalized = normalizeHermesSettings({ ...settings, enabled: true, autoStart: true });
      await stopHermesRuntime(normalized).catch(() => {});
      const started = await startHermesRuntime(normalized, { forceReplace: true });
      if (started.available) return started;
      return waitForHermesRuntime(normalized, { snapshot: started, attempts: 12, intervalMs: 800 });
    });
  },

  stop(settings = loadHermesSettings()) {
    return withStatus(() => stopHermesRuntime(settings));
  },

  cleanup(settings = loadHermesSettings()) {
    return withStatus(() => cleanupHermesRuntime(settings));
  },

  update(settings = loadHermesSettings()) {
    return withStatus(() => updateHermesRuntime(settings));
  },

  mapStatus: mapHermesStatus
};
