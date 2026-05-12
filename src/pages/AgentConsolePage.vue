<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { emit, listen } from '@tauri-apps/api/event';
import {
  HermesRuntimeManager,
  isDesktopRuntime,
  loadHermesSettings
} from '../services/hermes';
import { readJson, writeJson } from '../services/room/roomStorage';

const CHAT_HISTORY_KEY = 'roomChatHistory';
const CHAT_HISTORY_EVENT = 'tsukuyomi:room-chat-history-updated';

const props = defineProps({
  embedded: { type: Boolean, default: false }
});
const pageEmit = defineEmits(['go']);

const input = ref('');
const messages = ref([]);
const events = ref([]);
const sending = ref(false);
const preparing = ref(false);
const messageListRef = ref(null);
const eventListRef = ref(null);
const hermes = HermesRuntimeManager.state;
let unlistenChatHistory = null;

const statusLabel = computed(() => {
  if (!hermes.supported) return '当前平台不可用';
  if (hermes.available) return '服务就绪';
  if (hermes.running || hermes.status === 'starting') return '启动中';
  if (hermes.status === 'missing') return '待安装';
  if (hermes.status === 'prepared') return '已同步';
  if (hermes.status === 'disabled') return '已关闭';
  if (hermes.status === 'error') return '异常';
  return '待启动';
});

const statusHint = computed(() => {
  if (!hermes.supported) return '内置 Hermes 只在桌面端托管，移动端保留普通聊天能力。';
  if (hermes.available) return hermes.message || 'Hermes 本地服务可访问。';
  if (hermes.running) return hermes.message || 'Hermes 进程已启动，正在等待服务开放。';
  if (hermes.status === 'error') return hermes.lastError || hermes.message || 'Hermes 后台异常。';
  return hermes.message || 'Agent 控制台会直接调用 Hermes。';
});

const statusTone = computed(() => {
  if (hermes.available) return 'ready';
  if (hermes.running || hermes.status === 'starting') return 'busy';
  if (hermes.status === 'error') return 'error';
  return 'idle';
});

const canSend = computed(() => Boolean(input.value.trim()) && !sending.value && !preparing.value);

function uid() {
  return `agent-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function isDomEvent(value) {
  return value
    && typeof value === 'object'
    && typeof value.preventDefault === 'function'
    && typeof value.stopPropagation === 'function';
}

function formatTime(value = Date.now()) {
  return new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function roleLabel(role) {
  if (role === 'user') return 'You';
  if (role === 'assistant') return 'Hermes';
  return 'System';
}

function scrollMessages() {
  nextTick(() => {
    if (messageListRef.value) {
      messageListRef.value.scrollTop = messageListRef.value.scrollHeight;
    }
  });
}

function scrollEvents() {
  nextTick(() => {
    if (eventListRef.value) {
      eventListRef.value.scrollTop = eventListRef.value.scrollHeight;
    }
  });
}

function addEvent(content, type = 'info') {
  events.value.push({ id: uid(), content: String(content || ''), type, createdAt: Date.now() });
  events.value = events.value.slice(-30);
  scrollEvents();
}

function mapHistory(history) {
  return (Array.isArray(history) ? history : [])
    .filter((item) => item && ['user', 'assistant'].includes(item.role))
    .map((item) => ({
      id: uid(),
      role: item.role,
      content: String(item.content || ''),
      createdAt: Date.now()
    }));
}

function loadTranscript() {
  messages.value = mapHistory(readJson(CHAT_HISTORY_KEY, []));
  scrollMessages();
}

function syncTranscript() {
  if (!sending.value) loadTranscript();
}

function onStorage(event) {
  if (event.key === CHAT_HISTORY_KEY) syncTranscript();
}

async function broadcastHistoryUpdate() {
  window.dispatchEvent(new CustomEvent(CHAT_HISTORY_EVENT));
  if (!isDesktopRuntime()) return;
  await emit(CHAT_HISTORY_EVENT).catch(() => {});
}

async function refreshStatus(silent = false) {
  const snapshot = await HermesRuntimeManager.getStatus(loadHermesSettings());
  if (!silent) addEvent(snapshot.message || 'Hermes 状态已刷新', snapshot.available ? 'success' : 'info');
  return snapshot;
}

async function prepareAgent(silent = false) {
  preparing.value = true;
  const settings = { ...loadHermesSettings(), enabled: true, autoStart: true };
  try {
    if (!silent) addEvent('正在启动 Hermes Agent...');
    const ready = await HermesRuntimeManager.ensureReady(settings);
    if (!silent) {
      addEvent(ready.message || (ready.available ? 'Hermes Agent 已就绪' : 'Hermes Agent 未就绪'), ready.available ? 'success' : 'warning');
    }
    return ready;
  } catch (error) {
    if (!silent) addEvent(error.message || String(error), 'error');
    throw error;
  } finally {
    preparing.value = false;
  }
}

async function stopAgent() {
  preparing.value = true;
  try {
    const snapshot = await HermesRuntimeManager.stop(loadHermesSettings());
    addEvent(snapshot.message || 'Hermes Agent 已停止', snapshot.available ? 'warning' : 'success');
  } catch (error) {
    addEvent(error.message || String(error), 'error');
  } finally {
    preparing.value = false;
  }
}

async function resetAgent() {
  preparing.value = true;
  try {
    const snapshot = await HermesRuntimeManager.cleanup(loadHermesSettings());
    addEvent(snapshot.message || 'Hermes Agent 已重置', 'success');
  } catch (error) {
    addEvent(error.message || String(error), 'error');
  } finally {
    preparing.value = false;
  }
}

async function persistReply(userContent, assistantReply) {
  const history = readJson(CHAT_HISTORY_KEY, []);
  const nextHistory = [
    ...history,
    { role: 'user', content: userContent },
    { role: 'assistant', content: assistantReply }
  ].slice(-24);
  writeJson(CHAT_HISTORY_KEY, nextHistory);
  loadTranscript();
  await broadcastHistoryUpdate();
}

async function sendAgent(value = '') {
  if (isDomEvent(value)) value = '';
  const text = String(value || input.value || '').trim();
  if (!text || sending.value || preparing.value) return;

  const conversation = readJson(CHAT_HISTORY_KEY, []).slice(-12);
  const userMessage = { id: uid(), role: 'user', content: text, createdAt: Date.now() };
  const pendingMessage = { id: uid(), role: 'assistant', content: 'Hermes 正在处理...', pending: true, createdAt: Date.now() };
  messages.value.push(userMessage, pendingMessage);
  input.value = '';
  sending.value = true;
  scrollMessages();

  try {
    const ready = await prepareAgent(true);
    if (!ready.available) {
      throw new Error(ready.error || ready.message || 'Hermes 服务未就绪');
    }

    const settings = { ...loadHermesSettings(), enabled: true, autoStart: true, fallbackEnabled: false };
    const result = await HermesRuntimeManager.request({
      message: text,
      conversation,
      kind: 'agent',
      forceHermes: true,
      requiresTools: true,
      requiresPlanning: true,
      roomContext: '来自独立 Agent 控制台的显式调用。',
      settings
    });
    if (!result?.used || !result.reply) {
      throw new Error(result?.reason || 'Hermes 未接管本次任务');
    }

    pendingMessage.pending = false;
    pendingMessage.content = result.reply;
    await persistReply(text, result.reply);
    addEvent('Hermes Agent 已返回结果', 'success');
  } catch (error) {
    pendingMessage.pending = false;
    pendingMessage.role = 'system';
    pendingMessage.content = `Agent 调用失败：${error.message || String(error)}`;
    addEvent(error.message || String(error), 'error');
    scrollMessages();
  } finally {
    sending.value = false;
  }
}

onMounted(async () => {
  loadHermesSettings();
  loadTranscript();
  addEvent('Agent 控制台已打开');
  await refreshStatus(true);
  window.addEventListener(CHAT_HISTORY_EVENT, syncTranscript);
  window.addEventListener('storage', onStorage);
  if (isDesktopRuntime()) {
    unlistenChatHistory = await listen(CHAT_HISTORY_EVENT, syncTranscript).catch(() => null);
  }
});

onBeforeUnmount(() => {
  window.removeEventListener(CHAT_HISTORY_EVENT, syncTranscript);
  window.removeEventListener('storage', onStorage);
  if (unlistenChatHistory) {
    unlistenChatHistory();
    unlistenChatHistory = null;
  }
});
</script>

<template>
  <component :is="props.embedded ? 'section' : 'main'" class="page agent-console-page" :class="{ 'agent-console-embedded': props.embedded }">
    <header class="agent-console-hero" :class="{ 'agent-console-hero-embedded': props.embedded }">
      <div>
        <p class="agent-console-kicker">Hermes Agent</p>
        <h1 class="section-title">高级调试</h1>
        <p class="section-subtitle">这里保留 Hermes Runtime 的启动、停止、日志和配置快照；日常任务请从房间或任务中心进入。</p>
      </div>
      <div class="agent-console-actions">
        <button class="ghost-btn" type="button" @click="pageEmit('go', '/tasks')">任务中心</button>
        <button class="ghost-btn" type="button" @click="pageEmit('go', '/settings')">设置</button>
        <button class="primary-btn" type="button" :disabled="preparing || sending" @click="prepareAgent(false)">启动</button>
        <button class="ghost-btn" type="button" :disabled="preparing" @click="refreshStatus(false)">刷新</button>
        <button class="ghost-btn" type="button" :disabled="preparing || sending" @click="stopAgent">停止</button>
        <button class="danger-btn" type="button" :disabled="preparing || sending" @click="resetAgent">重置</button>
      </div>
    </header>

    <section class="agent-console-layout">
      <article class="room-settings-card agent-console-thread">
        <div class="agent-console-card-header">
          <h2>任务会话</h2>
          <span class="chip" :class="{ active: hermes.available }">{{ statusLabel }}</span>
        </div>

        <div ref="messageListRef" class="agent-console-messages">
          <div v-if="!messages.length" class="agent-console-empty">等待 Agent 任务</div>
          <article
            v-for="message in messages"
            :key="message.id"
            class="agent-console-message"
            :class="[`is-${message.role}`, { 'is-pending': message.pending }]"
          >
            <div class="agent-console-message-meta">
              <span>{{ roleLabel(message.role) }}</span>
              <time>{{ formatTime(message.createdAt) }}</time>
            </div>
            <p>{{ message.content }}</p>
          </article>
        </div>

        <form class="agent-console-composer" @submit.prevent="sendAgent">
          <textarea
            v-model="input"
            rows="3"
            placeholder="输入需要 Hermes 处理的任务"
            :disabled="sending || preparing"
            @keydown.enter.exact.prevent="sendAgent"
          />
          <button class="primary-btn" type="submit" :disabled="!canSend">发送</button>
        </form>
      </article>

      <aside class="agent-console-side">
        <article class="room-settings-card agent-console-status-card">
          <h2>运行状态</h2>
          <div class="agent-console-status" :class="`is-${statusTone}`">
            <span>{{ statusLabel }}</span>
            <small>{{ statusHint }}</small>
          </div>
          <div class="agent-console-chip-row">
            <span class="chip" :class="{ active: hermes.supported }">桌面托管</span>
            <span class="chip" :class="{ active: hermes.installed }">运行时</span>
            <span class="chip" :class="{ active: hermes.available }">API</span>
          </div>
          <div v-if="hermes.installPath || hermes.paths?.root" class="hermes-paths">
            <small v-if="hermes.installPath">Install: {{ hermes.installPath }}</small>
            <small v-if="hermes.paths?.root">Home: {{ hermes.paths.root }}</small>
          </div>
        </article>

        <article class="room-settings-card agent-console-log-card">
          <h2>事件</h2>
          <div ref="eventListRef" class="agent-console-events">
            <div
              v-for="event in events"
              :key="event.id"
              class="agent-console-event"
              :class="`is-${event.type}`"
            >
              <time>{{ formatTime(event.createdAt) }}</time>
              <span>{{ event.content }}</span>
            </div>
          </div>
        </article>

        <article class="room-settings-card agent-console-config-card">
          <h2>配置快照</h2>
          <pre class="hermes-config-preview">{{ hermes.configPreview || '等待配置同步' }}</pre>
        </article>
      </aside>
    </section>
  </component>
</template>
