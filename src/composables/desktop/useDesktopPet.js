import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { getCurrentWindow, LogicalPosition } from '@tauri-apps/api/window';
import { readJson, writeJson } from '../../services/room/roomStorage';
import { isPetWindow, persistDesktopPetWindowPosition, resolveDesktopPetWindowPosition } from '../../services/desktopPetWindow';

const PET_POSITION_KEY = 'tsukuyomi_desktop_pet_position';
const PET_PANEL_ID = 'desktopPetPanel';
const PET_WINDOW_TITLE = 'Tsukuyomi Space - Pet';

function isDesktopRuntime() {
  return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);
}

function noop() {}

function defaultPanelPosition() {
  return { right: '24px', bottom: '24px' };
}

function normalizePanelPosition(value) {
  const fallback = defaultPanelPosition();
  if (!value || typeof value !== 'object') return { ...fallback };
  return {
    left: value.left != null ? String(value.left) : undefined,
    top: value.top != null ? String(value.top) : undefined,
    right: value.right != null ? String(value.right) : fallback.right,
    bottom: value.bottom != null ? String(value.bottom) : fallback.bottom
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function toNumber(value, fallback = 0) {
  const next = Number(value);
  return Number.isFinite(next) ? next : fallback;
}

export function useDesktopPet() {
  const panelPosition = reactive(normalizePanelPosition(readJson(PET_POSITION_KEY, null)));
  const dragging = ref(null);
  const ready = ref(false);
  const petWindow = ref(false);
  let unlistenMoved = null;

  function persistPosition() {
    writeJson(PET_POSITION_KEY, { ...panelPosition });
  }

  async function persistWindowPosition(position) {
    await persistDesktopPetWindowPosition(position);
  }

  function resetPosition() {
    Object.assign(panelPosition, defaultPanelPosition());
    if (isDesktopRuntime() && petWindow.value) {
      placeWindowAtDefault({ ignoreSaved: true }).catch(noop);
      return;
    }
    persistPosition();
  }

  function panelStyle() {
    if (petWindow.value) {
      return {
        position: 'fixed',
        inset: '10px',
        width: 'auto',
        zIndex: 70
      };
    }
    const isDocked = panelPosition.left == null || panelPosition.top == null;
    return {
      position: 'fixed',
      left: isDocked ? 'auto' : panelPosition.left,
      top: isDocked ? 'auto' : panelPosition.top,
      right: isDocked ? (panelPosition.right || '24px') : 'auto',
      bottom: isDocked ? (panelPosition.bottom || '24px') : 'auto',
      width: 'min(360px, calc(100vw - 1.5rem))',
      zIndex: 70
    };
  }

  function ensureWithinViewport() {
    const panel = document.getElementById(PET_PANEL_ID);
    if (!panel || panelPosition.left == null || panelPosition.top == null) return;
    const rect = panel.getBoundingClientRect();
    const x = clamp(toNumber(panelPosition.left), 12, Math.max(12, window.innerWidth - rect.width - 12));
    const y = clamp(toNumber(panelPosition.top), 12, Math.max(12, window.innerHeight - rect.height - 12));
    panelPosition.left = `${Math.round(x)}px`;
    panelPosition.top = `${Math.round(y)}px`;
  }

  async function startDrag(event, panelId = PET_PANEL_ID) {
    if (!event || event.target?.closest?.('button, input, textarea, select, a')) return;
    if (isDesktopRuntime() && petWindow.value) {
      event.preventDefault();
      await getCurrentWindow().startDragging().catch(noop);
      return;
    }
    if (window.matchMedia('(max-width: 760px)').matches) return;
    const panel = document.getElementById(panelId);
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    dragging.value = {
      id: panelId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top
    };
    event.preventDefault();
    event.currentTarget?.setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event) {
    if (!dragging.value) return;
    const panel = document.getElementById(dragging.value.id);
    if (!panel) return;
    const x = clamp(event.clientX - dragging.value.offsetX, 12, Math.max(12, window.innerWidth - panel.offsetWidth - 12));
    const y = clamp(event.clientY - dragging.value.offsetY, 12, Math.max(12, window.innerHeight - panel.offsetHeight - 12));
    panelPosition.left = `${Math.round(x)}px`;
    panelPosition.top = `${Math.round(y)}px`;
    panelPosition.right = 'auto';
    panelPosition.bottom = 'auto';
  }

  function onPointerUp(event) {
    if (!dragging.value) return;
    event?.preventDefault?.();
    dragging.value = null;
    persistPosition();
  }

  async function enterWindowMode() {
    if (!isDesktopRuntime() || !isPetWindow()) return;
    const win = getCurrentWindow();

    await Promise.all([
      win.setDecorations(false).catch(noop),
      win.setShadow(false).catch(noop),
      win.setBackgroundColor?.('rgba(0,0,0,0)').catch(noop),
      win.setAlwaysOnTop(true).catch(noop),
      win.setSkipTaskbar(true).catch(noop),
      win.setResizable(false).catch(noop),
      win.setMaximizable(false).catch(noop),
      win.setMinimizable(false).catch(noop),
      win.setTitle(PET_WINDOW_TITLE).catch(noop)
    ]);
    petWindow.value = true;
    await placeWindowAtDefault();
    unlistenMoved = await win.onMoved(({ payload }) => {
      persistWindowPosition(payload).catch(noop);
    }).catch(() => null);
  }

  async function leaveWindowMode() {
    if (!isDesktopRuntime() || !petWindow.value) return;
    const win = getCurrentWindow();
    if (unlistenMoved) {
      unlistenMoved();
      unlistenMoved = null;
    }
    const currentPosition = await win.outerPosition().catch(() => null);
    if (currentPosition) await persistWindowPosition(currentPosition).catch(noop);
    petWindow.value = false;
  }

  async function closePetWindow() {
    if (isDesktopRuntime() && petWindow.value) {
      const currentPosition = await getCurrentWindow().outerPosition().catch(() => null);
      if (currentPosition) await persistWindowPosition(currentPosition).catch(noop);
      await getCurrentWindow().close().catch(noop);
    }
  }

  async function placeWindowAtDefault(options = {}) {
    const win = getCurrentWindow();
    const position = await resolveDesktopPetWindowPosition(options);
    await win.setPosition(new LogicalPosition(position.x, position.y)).catch(noop);
  }

  function onBeforeUnload() {
    leaveWindowMode().catch(noop);
  }

  onMounted(() => {
    ready.value = true;
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('resize', ensureWithinViewport);
    window.addEventListener('beforeunload', onBeforeUnload);
    requestAnimationFrame(ensureWithinViewport);
  });

  onBeforeUnmount(() => {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('resize', ensureWithinViewport);
    window.removeEventListener('beforeunload', onBeforeUnload);
    leaveWindowMode().catch(noop);
  });

  return {
    ready,
    panelStyle: computed(panelStyle),
    startDrag,
    resetPosition,
    enterWindowMode,
    leaveWindowMode,
    closePetWindow,
    isPetWindow: computed(() => petWindow.value)
  };
}
