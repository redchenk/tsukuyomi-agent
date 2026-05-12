const APP_BASE = import.meta.env.BASE_URL || '/';
const CORE_SCRIPT = appAsset('lib/live2dcubismcore-v5.min.js');
const ROOM_SCRIPT = `${appAsset('lib/bundled/live2d-room.iife.js')}?v=20260507-mobile-lowmem1`;
const LIVE2D_READY_EVENT = 'tsukuyomi:live2d-ready';
const LIVE2D_READY_TIMEOUT = 20000;
const LIVE2D_CONTAINER_TIMEOUT = 5000;

let loadingPromise = null;
let initialized = false;
let initPromise = null;
let initGeneration = 0;

function appAsset(path) {
  return `${APP_BASE}${String(path || '').replace(/^\/+/, '')}`;
}

if (typeof window !== 'undefined') {
  window.TSUKUYOMI_EXTERNAL_LIVE2D = true;
}

function readModelSettings() {
  try {
    const settings = JSON.parse(localStorage.getItem('roomModelSettings') || '{}');
    return {
      scale: Number(settings.scale || 1),
      xOffset: Number(settings.xOffset || 0),
      yOffset: Number(settings.yOffset || 0)
    };
  } catch (_) {
    return { scale: 1, xOffset: 0, yOffset: 0 };
  }
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-live2d-script="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === 'true') {
        resolve();
        return;
      }
      existing.addEventListener('load', resolve, { once: true });
      existing.addEventListener('error', reject, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.defer = true;
    script.dataset.live2dScript = src;
    script.addEventListener('load', () => {
      script.dataset.loaded = 'true';
      resolve();
    }, { once: true });
    script.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
    document.body.appendChild(script);
  });
}

function getLive2DContainer() {
  if (typeof document === 'undefined') return null;
  return document.getElementById('live2d-container');
}

function hasUsableLayout(element, minSize = 2) {
  if (!element || !element.isConnected) return false;
  const rect = element.getBoundingClientRect();
  const style = typeof window !== 'undefined' && window.getComputedStyle ? window.getComputedStyle(element) : null;
  return rect.width > minSize
    && rect.height > minSize
    && style?.display !== 'none'
    && style?.visibility !== 'hidden';
}

function getLive2DCanvas(container = getLive2DContainer()) {
  return container?.querySelector('canvas') || null;
}

function hasLive2DCanvas() {
  const container = getLive2DContainer();
  const canvas = getLive2DCanvas(container);
  return Boolean(
    hasUsableLayout(container, 16)
    && hasUsableLayout(canvas, 1)
    && canvas.width > 1
    && canvas.height > 1
  );
}

function clearLive2DCanvases() {
  getLive2DContainer()?.querySelectorAll('canvas').forEach((canvas) => canvas.remove());
}

function resetLive2DRuntime({ clearCanvas = false } = {}) {
  try {
    window.destroyTsukuyomiLive2DRoom?.();
  } catch (error) {
    console.warn('Live2D destroy failed:', error);
  }
  window.TSUKUYOMI_LIVE2D_READY = false;
  initialized = false;
  if (clearCanvas) clearLive2DCanvases();
}

function waitForLive2DContainer(timeout = LIVE2D_CONTAINER_TIMEOUT) {
  return new Promise((resolve, reject) => {
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

    function tick() {
      const container = getLive2DContainer();
      if (hasUsableLayout(container, 16)) {
        resolve(container);
        return;
      }
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now - startedAt > timeout) {
        reject(new Error('Live2D 容器未就绪，请重新进入房间后再试'));
        return;
      }
      requestAnimationFrame(tick);
    }

    tick();
  });
}

export function preloadLive2DResources() {
  const ua = navigator.userAgent || '';
  const useLowMemoryModel = /Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  [
    { href: CORE_SCRIPT, as: 'script' },
    { href: ROOM_SCRIPT, as: 'script' },
    {
      href: useLowMemoryModel
        ? appAsset('models/tsukimi-yachiyo/tsukimi-yachiyo-ios.model3.json')
        : appAsset('models/tsukimi-yachiyo/tsukimi-yachiyo.model3.json'),
      as: 'fetch',
      type: 'application/json'
    },
    { href: appAsset('models/tsukimi-yachiyo/tsukimi-yachiyo.moc3'), as: 'fetch', type: 'application/octet-stream' }
  ].forEach((resource) => {
    if (document.head.querySelector(`link[data-room-preload="${resource.href}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'preload';
    link.href = resource.href;
    link.as = resource.as;
    link.dataset.roomPreload = resource.href;
    if (resource.type) link.type = resource.type;
    if (resource.as === 'fetch') link.crossOrigin = 'anonymous';
    document.head.appendChild(link);
  });
}

export async function ensureLive2DScripts() {
  if (!loadingPromise) {
    window.TSUKUYOMI_EXTERNAL_LIVE2D = true;
    loadingPromise = loadScript(CORE_SCRIPT).then(() => loadScript(ROOM_SCRIPT));
  }
  return loadingPromise;
}

function waitForLive2DReady() {
  if (window.TSUKUYOMI_LIVE2D_READY && hasLive2DCanvas()) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      window.removeEventListener(LIVE2D_READY_EVENT, onReady);
      reject(new Error('Live2D 加载超时，请刷新页面重试'));
    }, LIVE2D_READY_TIMEOUT);

    function onReady() {
      if (!hasLive2DCanvas()) return;
      window.clearTimeout(timeoutId);
      window.removeEventListener(LIVE2D_READY_EVENT, onReady);
      resolve();
    }

    window.addEventListener(LIVE2D_READY_EVENT, onReady);
  });
}

export function isLive2DRoomMounted() {
  return Boolean(initialized && window.TSUKUYOMI_LIVE2D_READY && hasLive2DCanvas());
}

export async function initLive2DRoom({ force = false } = {}) {
  if (!force && isLive2DRoomMounted()) {
    applyLive2DModelSettings();
    return;
  }

  if (initPromise && !force) return initPromise;
  if (force && initPromise) {
    initGeneration += 1;
    resetLive2DRuntime({ clearCanvas: true });
    initPromise = null;
  }

  const generation = ++initGeneration;
  const currentPromise = (async () => {
    try {
      await ensureLive2DScripts();
      if (generation !== initGeneration) return;
      await waitForLive2DContainer();
      if (generation !== initGeneration) return;
      resetLive2DRuntime({ clearCanvas: true });
      if (typeof window.initTsukuyomiLive2DRoom !== 'function') {
        throw new Error('Live2D 初始化入口不存在');
      }
      const readyPromise = waitForLive2DReady();
      window.initTsukuyomiLive2DRoom();
      initialized = true;
      await readyPromise;
      if (generation !== initGeneration) return;
      if (!hasLive2DCanvas()) {
        throw new Error('Live2D canvas 未挂载成功，请重新进入房间后再试');
      }
      applyLive2DModelSettings();
    } catch (error) {
      if (generation === initGeneration) {
        resetLive2DRuntime({ clearCanvas: true });
      }
      throw error;
    }
  })();
  initPromise = currentPromise;

  try {
    await currentPromise;
  } finally {
    if (initPromise === currentPromise) initPromise = null;
  }
}

export function applyLive2DModelSettings() {
  const settings = readModelSettings();
  window.setLive2DModelSettings?.(settings.scale, settings.xOffset, settings.yOffset);
}

export function destroyLive2DRoom() {
  initGeneration += 1;
  resetLive2DRuntime({ clearCanvas: true });
  initPromise = null;
}

export function speakLive2D() {
  window.dispatchEvent(new CustomEvent('tsukuyomi:live2d-speak'));
}
