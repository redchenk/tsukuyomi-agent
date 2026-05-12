<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { defaultKnowledgeEntries } from '../constants/room/knowledgeEntries';
import {
  clearLocalMemories,
  deleteLocalMemory,
  getLocalMemory,
  getLocalMemoryUserKey,
  listLocalMemories,
  saveLocalMemory,
  searchLocalMemories
} from '../services/room/localMemory';
import { readJson, writeJson } from '../services/room/roomStorage';

const emit = defineEmits(['go']);

const query = ref('');
const typeFilter = ref('');
const memories = ref([]);
const loading = ref(false);
const saving = ref(false);
const statusMessage = ref('');
const storedUser = ref(readStoredUser());
const memoryEnabled = ref(readJson('roomMemorySettings', { enabled: true }).enabled !== false);
const serverStatus = reactive({ available: false, count: 0, message: '' });
const editor = reactive({
  open: false,
  id: '',
  type: 'preference',
  summary: '',
  content: '',
  tags: '',
  importance: 0.7,
  confidence: 0.85
});

const roomUser = computed(() => storedUser.value || null);
const token = computed(() => localStorage.getItem('tsukuyomi_token') || '');
const canUseServerMemory = computed(() => Boolean(roomUser.value?.id && token.value));
const useServerMemory = computed(() => canUseServerMemory.value && serverStatus.available);
const localUserKey = computed(() => (roomUser.value?.id ? `user:${roomUser.value.id}` : getLocalMemoryUserKey()));
const memoryModeLabel = computed(() => (canUseServerMemory.value ? '服务端私有记忆' : '本地浏览器记忆'));
const memoryLocationText = computed(() => (canUseServerMemory.value
  ? '已登录，优先使用服务端记忆；离线或服务异常时不会影响本地聊天。'
  : '当前使用本机 IndexedDB 记忆，不会上传服务器。'));
const memoryTypeOptions = [
  { value: '', label: '全部类型' },
  { value: 'profile', label: '用户画像' },
  { value: 'preference', label: '偏好规则' },
  { value: 'project', label: '项目记忆' },
  { value: 'episodic', label: '事件记忆' },
  { value: 'semantic', label: '语义记忆' },
  { value: 'conversation', label: '对话片段' },
  { value: 'note', label: '笔记' }
];
const knowledgeSettings = computed(() => readJson('roomKnowledgeSettings', null));
const knowledgeEntries = computed(() => {
  const entries = Array.isArray(knowledgeSettings.value?.entries) && knowledgeSettings.value.entries.length
    ? knowledgeSettings.value.entries
    : defaultKnowledgeEntries();
  return entries.filter((item) => item && item.enabled !== false);
});
const filteredMemories = computed(() => memories.value);
const memoryCountText = computed(() => (memoryEnabled.value ? `${memories.value.length} 条` : '未启用'));

async function loadMemories() {
  loading.value = true;
  statusMessage.value = '';
  try {
    storedUser.value = readStoredUser();
    if (canUseServerMemory.value) {
      try {
        await loadServerStatus();
        memories.value = await loadServerMemories();
        serverStatus.available = true;
        serverStatus.count = memories.value.length || serverStatus.count;
        statusMessage.value = `已读取 ${memories.value.length} 条${memoryModeLabel.value}`;
      } catch (error) {
        serverStatus.available = false;
        serverStatus.message = `服务端记忆不可用：${error.message}`;
        memories.value = await loadLocalVisibleMemories();
        statusMessage.value = `服务端记忆暂不可用，已显示 ${memories.value.length} 条本地记忆。`;
      }
      return;
    }
    memories.value = await loadLocalVisibleMemories();
    statusMessage.value = `已读取 ${memories.value.length} 条${memoryModeLabel.value}`;
  } catch (error) {
    statusMessage.value = `读取记忆失败：${error.message}`;
    memories.value = [];
  } finally {
    loading.value = false;
  }
}

async function loadLocalVisibleMemories() {
  return query.value.trim()
    ? searchLocalMemories(localUserKey.value, query.value.trim(), { limit: 80, type: typeFilter.value })
    : listLocalMemories(localUserKey.value, { limit: 80, type: typeFilter.value });
}

async function loadServerStatus() {
  if (!canUseServerMemory.value) {
    serverStatus.available = false;
    serverStatus.count = 0;
    serverStatus.message = '未登录，使用本地记忆';
    return;
  }
  try {
    const response = await fetch('/api/room/memory/status', {
      headers: memoryAuthHeaders()
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.message || `HTTP ${response.status}`);
    serverStatus.available = true;
    serverStatus.count = Number(result.data?.count || 0);
    serverStatus.message = '服务端记忆可用';
  } catch (error) {
    serverStatus.available = false;
    serverStatus.message = `服务端状态不可用：${error.message}`;
  }
}

async function loadServerMemories() {
  const params = new URLSearchParams({ limit: '80' });
  if (query.value.trim()) params.set('q', query.value.trim());
  if (typeFilter.value && !query.value.trim()) params.set('type', typeFilter.value);
  const response = await fetch(`/api/room/memory?${params}`, {
    headers: memoryAuthHeaders()
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) throw new Error(result.message || `HTTP ${response.status}`);
  return Array.isArray(result.data) ? result.data.map(normalizeMemoryItem) : [];
}

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('tsukuyomi_user') || 'null');
  } catch (_) {
    return null;
  }
}

function memoryAuthHeaders(extra = {}) {
  return { ...extra, Authorization: `Bearer ${token.value}` };
}

function normalizeTags(value) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  return String(value || '').split(',').map((item) => item.trim()).filter(Boolean);
}

function normalizeMemoryItem(item = {}) {
  return {
    ...item,
    type: item.type || 'conversation',
    summary: item.summary || '',
    content: item.content || '',
    importance: Number(item.importance ?? 0.5),
    confidence: Number(item.confidence ?? 0.8),
    tags: normalizeTags(item.tags),
    createdAt: item.createdAt || item.created_at || '',
    updatedAt: item.updatedAt || item.updated_at || item.createdAt || item.created_at || ''
  };
}

function memoryTypeLabel(type) {
  return memoryTypeOptions.find((item) => item.value === type)?.label || type || '记忆';
}

function formatTime(value) {
  if (!value) return '';
  return new Date(value).toLocaleString([], {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function resetEditor() {
  Object.assign(editor, {
    open: false,
    id: '',
    type: 'preference',
    summary: '',
    content: '',
    tags: '',
    importance: 0.7,
    confidence: 0.85
  });
}

function startCreateMemory() {
  resetEditor();
  editor.open = true;
}

async function startEditMemory(item) {
  let detail = normalizeMemoryItem(item);
  if (!detail.content && useServerMemory.value) {
    detail = normalizeMemoryItem(await fetchServerMemoryDetail(item.id));
  } else if (!detail.content) {
    detail = normalizeMemoryItem(await getLocalMemory(localUserKey.value, item.id) || item);
  }
  Object.assign(editor, {
    open: true,
    id: detail.id,
    type: detail.type || 'preference',
    summary: detail.summary || '',
    content: detail.content || '',
    tags: normalizeTags(detail.tags).join(', '),
    importance: Number(detail.importance ?? 0.7),
    confidence: Number(detail.confidence ?? 0.85)
  });
}

async function fetchServerMemoryDetail(id) {
  const response = await fetch(`/api/room/memory/${encodeURIComponent(id)}`, {
    headers: memoryAuthHeaders()
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) throw new Error(result.message || `HTTP ${response.status}`);
  return result.data || {};
}

function editorPayload() {
  return {
    id: editor.id || undefined,
    type: editor.type || 'preference',
    summary: editor.summary.trim(),
    content: editor.content.trim(),
    importance: Number(editor.importance),
    confidence: Number(editor.confidence),
    tags: normalizeTags(editor.tags)
  };
}

async function saveMemoryEdit() {
  const payload = editorPayload();
  if (!payload.summary || !payload.content) {
    statusMessage.value = '请填写记忆摘要和内容。';
    return;
  }
  saving.value = true;
  try {
    if (useServerMemory.value) {
      await saveServerMemory(payload);
    } else {
      await saveLocalMemory(localUserKey.value, payload);
    }
    statusMessage.value = editor.id ? '记忆已更新。' : '记忆已添加。';
    resetEditor();
    await loadMemories();
  } catch (error) {
    statusMessage.value = `保存失败：${error.message}`;
  } finally {
    saving.value = false;
  }
}

async function saveServerMemory(payload) {
  if (payload.id) {
    const response = await fetch(`/api/room/memory/${encodeURIComponent(payload.id)}`, {
      method: 'PATCH',
      headers: memoryAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.message || `HTTP ${response.status}`);
    return;
  }
  const response = await fetch('/api/room/memory', {
    method: 'POST',
    headers: memoryAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      ...payload,
      userMessage: `请记住：${payload.content}`,
      assistantReply: payload.summary,
      explicit: true
    })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) throw new Error(result.message || `HTTP ${response.status}`);
}

async function deleteMemory(item) {
  if (!confirm(`确定删除“${item.summary || '这条记忆'}”吗？`)) return;
  try {
    if (useServerMemory.value) {
      const response = await fetch(`/api/room/memory/${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
        headers: memoryAuthHeaders()
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.message || `HTTP ${response.status}`);
    } else {
      await deleteLocalMemory(localUserKey.value, item.id);
    }
    statusMessage.value = '记忆已删除。';
    if (editor.id === item.id) resetEditor();
    await loadMemories();
  } catch (error) {
    statusMessage.value = `删除失败：${error.message}`;
  }
}

async function clearMemories() {
  if (!memories.value.length) return;
  if (!confirm(`确定清空当前用户的全部${memoryModeLabel.value}吗？`)) return;
  try {
    if (useServerMemory.value) {
      const response = await fetch('/api/room/memory', {
        method: 'DELETE',
        headers: memoryAuthHeaders()
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.message || `HTTP ${response.status}`);
    } else {
      await clearLocalMemories(localUserKey.value);
    }
    resetEditor();
    statusMessage.value = '记忆已清空。';
    await loadMemories();
  } catch (error) {
    statusMessage.value = `清空失败：${error.message}`;
  }
}

function toggleMemoryEnabled() {
  memoryEnabled.value = !memoryEnabled.value;
  writeJson('roomMemorySettings', { ...readJson('roomMemorySettings', {}), enabled: memoryEnabled.value });
  statusMessage.value = memoryEnabled.value ? '长期记忆已开启。' : '长期记忆已关闭。';
}

onMounted(() => {
  loadMemories();
});
</script>

<template>
  <main class="page agent-console-page memory-center-page">
    <header class="agent-console-hero">
      <div>
        <p class="agent-console-kicker">Memory Center</p>
        <h1 class="section-title">记忆中心</h1>
        <p class="section-subtitle">管理八千代能长期参考的用户画像、偏好、项目记忆和角色知识。</p>
      </div>
      <div class="agent-console-actions">
        <button class="primary-btn" type="button" @click="startCreateMemory">新增记忆</button>
        <button class="primary-btn" type="button" @click="emit('go', '/')">回到房间</button>
        <button class="ghost-btn" type="button" @click="emit('go', '/settings')">管理设置</button>
      </div>
    </header>

    <section class="task-summary-grid">
      <article class="room-settings-card task-summary-card">
        <span class="chip" :class="{ active: memoryEnabled }">长期记忆</span>
        <strong>{{ memoryCountText }}</strong>
        <small>{{ memoryLocationText }}</small>
      </article>
      <article class="room-settings-card task-summary-card">
        <span class="chip" :class="{ active: canUseServerMemory ? serverStatus.available : true }">{{ memoryModeLabel }}</span>
        <strong>{{ canUseServerMemory ? `${serverStatus.count || memories.length} 条` : localUserKey.replace(/^guest:/, '本机 ') }}</strong>
        <small>{{ canUseServerMemory ? (serverStatus.message || '正在检查服务端记忆状态') : '本地数据只保存在当前设备。' }}</small>
      </article>
      <article class="room-settings-card task-summary-card">
        <span class="chip" :class="{ active: knowledgeSettings?.enabled !== false }">角色知识库</span>
        <strong>{{ knowledgeEntries.length }} 条</strong>
        <small>聊天时会按问题选取相关知识注入上下文。</small>
      </article>
    </section>

    <section class="agent-console-layout task-center-layout">
      <article class="room-settings-card agent-console-thread">
        <div class="agent-console-card-header">
          <h2>长期记忆</h2>
          <div class="agent-console-actions">
            <button class="ghost-btn compact" type="button" @click="toggleMemoryEnabled">
              {{ memoryEnabled ? '关闭记忆' : '开启记忆' }}
            </button>
            <button class="ghost-btn compact" type="button" @click="loadMemories">{{ loading ? '读取中' : '刷新' }}</button>
          </div>
        </div>
        <div class="memory-toolbar">
          <input v-model="query" type="text" placeholder="搜索记忆、偏好或项目">
          <select v-model="typeFilter">
            <option v-for="item in memoryTypeOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
          </select>
          <button class="ghost-btn" type="button" @click="loadMemories">{{ loading ? '检索中' : '检索' }}</button>
          <button class="primary-btn" type="button" @click="startCreateMemory">新增</button>
        </div>
        <p v-if="statusMessage" class="memory-status-line">{{ statusMessage }}</p>

        <form v-if="editor.open" class="memory-editor memory-center-editor" @submit.prevent="saveMemoryEdit">
          <div class="memory-editor-head">
            <h3>{{ editor.id ? '编辑记忆' : '新增记忆' }}</h3>
            <button class="ghost-btn compact" type="button" @click="resetEditor">取消</button>
          </div>
          <label>类型
            <select v-model="editor.type">
              <option v-for="item in memoryTypeOptions.filter((option) => option.value)" :key="item.value" :value="item.value">{{ item.label }}</option>
            </select>
          </label>
          <label>摘要
            <input v-model="editor.summary" type="text" placeholder="一句话概括这条记忆">
          </label>
          <label>内容
            <textarea v-model="editor.content" placeholder="写下要让八千代长期参考的内容"></textarea>
          </label>
          <label>标签
            <input v-model="editor.tags" type="text" placeholder="逗号分隔，例如 项目, 偏好">
          </label>
          <div class="memory-score-row">
            <label>重要度 <strong>{{ Number(editor.importance).toFixed(2) }}</strong><input v-model="editor.importance" type="range" min="0" max="1" step="0.05"></label>
            <label>置信度 <strong>{{ Number(editor.confidence).toFixed(2) }}</strong><input v-model="editor.confidence" type="range" min="0" max="1" step="0.05"></label>
          </div>
          <div class="button-row">
            <button class="primary-btn" type="submit" :disabled="saving">{{ saving ? '保存中' : '保存记忆' }}</button>
            <button class="ghost-btn" type="button" @click="resetEditor">取消</button>
          </div>
        </form>

        <div v-if="!filteredMemories.length" class="agent-console-empty task-empty">
          {{ loading ? '正在读取记忆...' : `还没有匹配的${memoryModeLabel}。` }}
        </div>
        <div v-else class="memory-list">
          <article v-for="item in filteredMemories" :key="item.id" class="memory-item">
            <div class="memory-item-head">
              <span class="chip">{{ memoryTypeLabel(item.type) }}</span>
              <span class="field-hint">{{ formatTime(item.updatedAt || item.createdAt) }}</span>
              <span class="field-hint">重要度 {{ Number(item.importance || 0).toFixed(2) }} · 置信度 {{ Number(item.confidence || 0).toFixed(2) }}</span>
            </div>
            <strong>{{ item.summary || '未命名记忆' }}</strong>
            <p>{{ item.content }}</p>
            <div v-if="item.tags?.length" class="memory-tags">
              <span v-for="tag in item.tags" :key="`${item.id}-${tag}`">{{ tag }}</span>
            </div>
            <div class="button-row">
              <button class="ghost-btn compact" type="button" @click="startEditMemory(item)">编辑</button>
              <button class="danger-btn compact" type="button" @click="deleteMemory(item)">删除</button>
            </div>
          </article>
        </div>
      </article>

      <aside class="agent-console-side">
        <article class="room-settings-card agent-console-status-card">
          <h2>记忆状态</h2>
          <div class="task-guide-list">
            <p><strong>存储位置</strong><span>{{ memoryModeLabel }}</span></p>
            <p><strong>启用状态</strong><span>{{ memoryEnabled ? '已开启，会参与聊天上下文' : '已关闭，只保留已有数据' }}</span></p>
            <p><strong>服务状态</strong><span>{{ canUseServerMemory ? (serverStatus.message || '等待检查') : '当前未使用服务端记忆' }}</span></p>
          </div>
          <div class="button-row">
            <button class="ghost-btn compact" type="button" @click="emit('go', '/settings')">记忆设置</button>
            <button class="danger-btn compact" type="button" @click="clearMemories">清空记忆</button>
          </div>
        </article>
        <article class="room-settings-card agent-console-status-card">
          <h2>角色知识</h2>
          <div class="memory-list compact-list">
            <article v-for="item in knowledgeEntries.slice(0, 8)" :key="item.id || item.title" class="memory-item knowledge-item">
              <strong>{{ item.title }}</strong>
              <p>{{ item.content }}</p>
            </article>
          </div>
        </article>
      </aside>
    </section>
  </main>
</template>
