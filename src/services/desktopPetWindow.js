import { invoke } from '@tauri-apps/api/core';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { currentMonitor, getCurrentWindow, primaryMonitor } from '@tauri-apps/api/window';
import { readJson, writeJson } from './room/roomStorage';

const PET_WINDOW_LABEL = 'pet';
const PET_WINDOW_POSITION_KEY = 'tsukuyomi_desktop_pet_window_position_v2';
const PET_WINDOW_SIZE = { width: 380, height: 560 };
const PET_WINDOW_MARGIN = 24;

export function isDesktopRuntime() {
  return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);
}

function normalizeWindowPosition(value) {
  if (!value || typeof value !== 'object') return null;
  const x = Number(value.x);
  const y = Number(value.y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function getMonitorWorkArea(monitor) {
  const scaleFactor = Number(monitor?.scaleFactor) || 1;
  const area = monitor?.workArea || null;
  const position = area?.position || monitor?.position || null;
  const size = area?.size || monitor?.size || null;
  if (!position || !size) return null;
  return {
    x: Number(position.x) / scaleFactor,
    y: Number(position.y) / scaleFactor,
    width: Number(size.width) / scaleFactor,
    height: Number(size.height) / scaleFactor
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

async function getMonitor() {
  return (await currentMonitor().catch(() => null)) || (await primaryMonitor().catch(() => null));
}

async function toLogicalPosition(position) {
  const normalized = normalizeWindowPosition(position);
  if (!normalized) return null;
  const scaleFactor = await getCurrentWindow().scaleFactor().catch(() => window.devicePixelRatio || 1);
  return {
    x: normalized.x / scaleFactor,
    y: normalized.y / scaleFactor
  };
}

async function safePetPosition({ ignoreSaved = false } = {}) {
  const monitor = await getMonitor();
  const workArea = getMonitorWorkArea(monitor);
  const saved = !ignoreSaved ? normalizeWindowPosition(readJson(PET_WINDOW_POSITION_KEY, null)) : null;
  if (saved) {
    if (!workArea) return saved;
    const minX = workArea.x + PET_WINDOW_MARGIN;
    const minY = workArea.y + PET_WINDOW_MARGIN;
    const maxX = workArea.x + Math.max(PET_WINDOW_MARGIN, workArea.width - PET_WINDOW_SIZE.width - PET_WINDOW_MARGIN);
    const maxY = workArea.y + Math.max(PET_WINDOW_MARGIN, workArea.height - PET_WINDOW_SIZE.height - PET_WINDOW_MARGIN);
    return {
      x: clamp(saved.x, minX, maxX),
      y: clamp(saved.y, minY, maxY)
    };
  }

  if (!workArea) return { x: PET_WINDOW_MARGIN, y: PET_WINDOW_MARGIN };
  return {
    x: workArea.x + Math.max(PET_WINDOW_MARGIN, workArea.width - PET_WINDOW_SIZE.width - PET_WINDOW_MARGIN),
    y: workArea.y + Math.max(PET_WINDOW_MARGIN, workArea.height - PET_WINDOW_SIZE.height - PET_WINDOW_MARGIN)
  };
}

async function createDesktopPetWindow() {
  try {
    await invoke('open_desktop_pet');
    return true;
  } catch (error) {
    console.warn('Backend pet window launch failed, falling back to webview API:', error);
    return false;
  }
}

export function isPetWindow() {
  if (!isDesktopRuntime()) return false;
  return getCurrentWindow().label === PET_WINDOW_LABEL;
}

export async function openDesktopPetWindow() {
  if (!isDesktopRuntime()) return false;
  if (isPetWindow()) return true;

  const backendOpened = await createDesktopPetWindow();
  if (backendOpened) return true;

  const existing = await WebviewWindow.getByLabel(PET_WINDOW_LABEL).catch((error) => {
    console.warn('Unable to check existing desktop pet window:', error);
    return null;
  });
  if (existing) {
    await existing.show().catch(() => {});
    await existing.setFocus().catch(() => {});
    return true;
  }

  const position = await safePetPosition();
  const petWindow = new WebviewWindow(PET_WINDOW_LABEL, {
    url: 'index.html#/pet',
    title: 'Tsukuyomi Space - Pet',
    width: PET_WINDOW_SIZE.width,
    height: PET_WINDOW_SIZE.height,
    x: position.x,
    y: position.y,
    decorations: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    shadow: false,
    focus: true,
    visible: true
  });

  return new Promise((resolve) => {
    const timeoutId = window.setTimeout(() => {
      console.error('Timed out while creating desktop pet window');
      resolve(false);
    }, 4000);

    petWindow.once('tauri://created', async () => {
      window.clearTimeout(timeoutId);
      await petWindow.setBackgroundColor?.('rgba(0,0,0,0)').catch(() => {});
      await petWindow.setAlwaysOnTop(true).catch(() => {});
      await petWindow.setFocus().catch(() => {});
      resolve(true);
    });

    petWindow.once('tauri://error', (event) => {
      window.clearTimeout(timeoutId);
      console.error('Failed to create desktop pet window:', event.payload);
      resolve(false);
    });
  });
}

export async function persistDesktopPetWindowPosition(position) {
  const logical = await toLogicalPosition(position);
  if (!logical) return;
  writeJson(PET_WINDOW_POSITION_KEY, {
    x: Math.round(logical.x),
    y: Math.round(logical.y)
  });
}

export { PET_WINDOW_LABEL, PET_WINDOW_SIZE };
export { safePetPosition as resolveDesktopPetWindowPosition };
