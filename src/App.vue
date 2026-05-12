<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { RouterView, useRoute, useRouter } from 'vue-router';
import { ensureHermesRuntime, loadHermesSettings, stopHermesRuntime } from './services/hermes';
import { isDesktopRuntime, isPetWindow, openDesktopPetWindow } from './services/desktopPetWindow';

const route = useRoute();
const router = useRouter();
const theme = ref(localStorage.getItem('tsukuyomi_theme') || 'dark');
const appMode = computed(() => {
  if (route.name === 'pet') return 'pet';
  if (route.name === 'settings') return 'settings';
  if (route.name === 'agent') return 'agent';
  return 'room';
});

const navItems = computed(() => [
  { path: '/', label: 'Room', icon: '\u25d0', active: route.name === 'room' },
  { path: '/agent', label: 'Agent', icon: 'A', active: route.name === 'agent' },
  { path: '/settings', label: 'Settings', icon: '\u2699', active: route.name === 'settings' },
  { path: '/pet', label: 'Pet', icon: '\u2726', active: route.name === 'pet' }
]);
let unlistenPetModeClosed = null;

function startHermesIfNeeded() {
  if (!isDesktopRuntime() || isPetWindow()) return;
  const settings = loadHermesSettings();
  if (settings.enabled && settings.autoStart) {
    ensureHermesRuntime(settings).catch((error) => {
      console.warn('Hermes runtime auto-start failed:', error);
    });
  }
}

function stopHermesIfNeeded() {
  if (!isDesktopRuntime() || isPetWindow()) return;
  const settings = loadHermesSettings();
  if (settings.autoStop) {
    stopHermesRuntime(settings).catch((error) => {
      console.warn('Hermes runtime auto-stop failed:', error);
    });
  }
}

function dispatchPetModeEvent(name) {
  window.dispatchEvent(new CustomEvent(name));
}

async function minimizeMainWindow() {
  if (!isDesktopRuntime() || isPetWindow()) return;
  await getCurrentWindow().minimize().catch(() => {});
}

async function restoreMainWindow() {
  if (!isDesktopRuntime() || isPetWindow()) return;
  const win = getCurrentWindow();
  await win.unminimize().catch(() => {});
  await win.show().catch(() => {});
  await win.setFocus().catch(() => {});
}

async function go(path) {
  if (path === '/pet' && !isPetWindow()) {
    if (isDesktopRuntime()) {
      const opened = await openDesktopPetWindow();
      if (opened) {
        dispatchPetModeEvent('tsukuyomi:enter-pet-mode');
        await minimizeMainWindow();
      }
      if (!opened) {
        window.alert('桌宠窗口打开失败，请重启应用后重试。');
      }
      return;
    }
    router.push(path);
    return;
  }
  router.push(path);
}

function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark';
}

watch(theme, (nextTheme) => {
  const value = nextTheme === 'dark' ? 'dark' : 'light';
  localStorage.setItem('tsukuyomi_theme', value);
  document.documentElement.dataset.theme = value;
}, { immediate: true });

watch(appMode, (nextMode) => {
  document.body.classList.remove('vue-room-route', 'vue-pet-route', 'vue-settings-route', 'vue-agent-route');
  document.body.classList.add(`vue-${nextMode}-route`);
  document.documentElement.dataset.routeMode = nextMode;
  if (nextMode === 'pet') {
    window.dispatchEvent(new CustomEvent('tsukuyomi:enter-pet-mode'));
  }
}, { immediate: true });

onMounted(async () => {
  if (!isDesktopRuntime() || isPetWindow()) return;
  startHermesIfNeeded();
  unlistenPetModeClosed = await listen('tsukuyomi:leave-pet-mode', () => {
    dispatchPetModeEvent('tsukuyomi:leave-pet-mode');
    restoreMainWindow();
  }).catch(() => null);
});

onBeforeUnmount(() => {
  stopHermesIfNeeded();
  if (unlistenPetModeClosed) {
    unlistenPetModeClosed();
    unlistenPetModeClosed = null;
  }
});
</script>

<template>
  <div class="agent-shell" :class="[`agent-shell-${appMode}`, { 'room-shell': appMode === 'room' }]">
    <aside v-if="appMode !== 'pet'" class="agent-nav site-rail" aria-label="Tsukuyomi app navigation">
      <a class="rail-mark" href="/" aria-label="Tsukuyomi Space" @click.prevent="go('/')">月</a>
      <nav class="rail-nav">
      <a
        v-for="item in navItems"
        :key="item.path"
        :href="router.resolve(item.path).href"
        class="rail-link"
        :class="{ active: item.active }"
        :aria-label="item.label"
        :title="item.label"
        @click.prevent="go(item.path)"
      >
        <span aria-hidden="true">{{ item.icon }}</span>
        <span class="rail-label">{{ item.label }}</span>
      </a>
      </nav>
      <div class="rail-footer">
        <button
          class="rail-link rail-theme"
          type="button"
          :aria-label="theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
          :title="theme === 'dark' ? 'Light' : 'Dark'"
          @click="toggleTheme"
        >
          <span aria-hidden="true">{{ theme === 'dark' ? '\u263e' : '\u2600' }}</span>
          <span class="rail-label">{{ theme === 'dark' ? 'Light' : 'Dark' }}</span>
        </button>
      </div>
    </aside>

    <RouterView v-slot="{ Component }">
      <KeepAlive include="RoomPage">
        <component
          :is="Component"
          @go="go"
          @toggle-theme="toggleTheme"
        />
      </KeepAlive>
    </RouterView>
  </div>
</template>
