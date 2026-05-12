<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ROOM_CHAT_DRAFT_KEY } from '../composables/room/useRoomChat';
import { HermesRuntimeManager, loadHermesSettings } from '../services/hermes';
import {
  TASK_HISTORY_EVENT,
  readTaskHistory,
  taskStatusLabel,
  taskTypeLabel
} from '../services/tasks/taskStorage';

const emit = defineEmits(['go']);
const route = useRoute();
const router = useRouter();

const tasks = ref([]);
const copiedTaskId = ref('');
const hermes = HermesRuntimeManager.state;

const currentTask = computed(() => tasks.value.find((task) => ['pending', 'running'].includes(task.status)) || tasks.value[0] || null);
const selectedTaskId = computed(() => String(route.query.task || ''));
const selectedTask = computed(() => (
  tasks.value.find((task) => task.id === selectedTaskId.value)
  || currentTask.value
  || null
));
const completedCount = computed(() => tasks.value.filter((task) => task.status === 'success').length);
const fallbackCount = computed(() => tasks.value.filter((task) => task.status === 'fallback').length);
const hermesStatus = computed(() => HermesRuntimeManager.mapStatus(hermes));
const hermesLabel = computed(() => hermesStatus.value.label);
const selectedSteps = computed(() => normalizeSteps(selectedTask.value));
const selectedTools = computed(() => normalizeTools(selectedTask.value?.usedTools));

function loadTasks() {
  tasks.value = readTaskHistory();
}

function formatTime(value) {
  if (!value) return '未知时间';
  return new Date(value).toLocaleString([], {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

async function copyTask(task) {
  const text = [
    task.title,
    '',
    task.input ? `任务：${task.input}` : '',
    task.result ? `结果：${task.result}` : '',
    task.error ? `错误：${task.error}` : ''
  ].filter(Boolean).join('\n');
  await navigator.clipboard?.writeText(text).catch(() => {});
  copiedTaskId.value = task.id;
  window.setTimeout(() => {
    if (copiedTaskId.value === task.id) copiedTaskId.value = '';
  }, 1600);
}

function selectTask(task) {
  if (!task?.id) return;
  router.replace({ path: '/tasks', query: { task: task.id } }).catch(() => {});
}

function modeForTask(task) {
  if (task?.type === 'search') return 'search';
  if (task?.type === 'vision') return 'vision';
  return 'agent';
}

function rerunTask(task) {
  if (!task) return;
  const text = String(task.metadata?.originalMessage || task.input || '')
    .replace(/\n\[image:.*?\]\s*$/i, '')
    .trim();
  localStorage.setItem(ROOM_CHAT_DRAFT_KEY, JSON.stringify({
    text,
    mode: modeForTask(task),
    autoSend: true,
    sourceTaskId: task.id
  }));
  emit('go', '/');
}

function statusClass(status) {
  return `is-${status || 'idle'}`;
}

function taskDetail(task) {
  if (task.error) return task.error;
  if (task.metadata?.fallbackReason) return `回退原因：${task.metadata.fallbackReason}`;
  if (task.metadata?.routeReason) return `路由原因：${task.metadata.routeReason}`;
  if (task.metadata?.usedHermes) return '已由 Hermes Agent 处理。';
  return '';
}

function normalizeSteps(task) {
  if (!task) return [];
  if (Array.isArray(task.steps) && task.steps.length) {
    return task.steps.map((step, index) => ({
      id: step.id || `${task.id}-step-${index}`,
      title: step.title || `步骤 ${index + 1}`,
      status: step.status || task.status || 'success',
      detail: step.detail || '',
      createdAt: step.createdAt || task.createdAt
    }));
  }
  const detail = taskDetail(task);
  const firstStatus = task.status === 'error' ? 'error' : task.status === 'running' ? 'running' : 'success';
  return [
    {
      id: `${task.id}-route`,
      title: task.metadata?.usedHermes ? '进入深度任务能力' : '判断处理方式',
      status: firstStatus,
      detail: detail || taskStatusLabel(task.status),
      createdAt: task.createdAt
    },
    {
      id: `${task.id}-result`,
      title: task.status === 'fallback' ? '回退为普通聊天' : '生成结果',
      status: task.status === 'error' ? 'error' : task.status || 'success',
      detail: task.error || (task.result ? '结果已写入聊天记录。' : '等待结果。'),
      createdAt: task.updatedAt || task.createdAt
    }
  ];
}

function normalizeTools(tools = []) {
  if (!Array.isArray(tools)) return [];
  return tools.map((tool, index) => {
    if (typeof tool === 'string') {
      return {
        id: `tool-${index}-${tool}`,
        name: tool,
        status: 'success',
        inputSummary: '',
        outputSummary: ''
      };
    }
    return {
      id: tool.id || `tool-${index}-${tool.name || 'tool'}`,
      name: tool.name || tool.tool || '工具调用',
      status: tool.status || 'success',
      inputSummary: tool.inputSummary || tool.input || '',
      outputSummary: tool.outputSummary || tool.output || tool.result || ''
    };
  });
}

function stepTime(step) {
  return step.createdAt ? formatTime(step.createdAt) : '';
}

onMounted(() => {
  loadTasks();
  window.addEventListener(TASK_HISTORY_EVENT, loadTasks);
  HermesRuntimeManager.getStatus(loadHermesSettings()).catch(() => {});
});

onBeforeUnmount(() => {
  window.removeEventListener(TASK_HISTORY_EVENT, loadTasks);
});
</script>

<template>
  <main class="page agent-console-page task-center-page">
    <header class="agent-console-hero task-center-hero">
      <div>
        <p class="agent-console-kicker">Task Center</p>
        <h1 class="section-title">任务中心</h1>
        <p class="section-subtitle">深度任务会从房间聊天里自动进入这里，普通聊天仍留在八千代的主对话中。</p>
      </div>
      <div class="agent-console-actions">
        <button class="primary-btn" type="button" @click="emit('go', '/')">回到房间</button>
        <button class="ghost-btn" type="button" @click="emit('go', '/settings/advanced')">高级调试</button>
      </div>
    </header>

    <section class="task-summary-grid">
      <article class="room-settings-card task-summary-card">
        <span class="chip active">{{ hermesLabel }}</span>
        <strong>{{ hermes.message || '等待深度任务请求' }}</strong>
        <small>用户不需要手动启动 Hermes；需要复杂能力时会由房间聊天自动准备。状态：{{ hermesStatus.technicalStatus }}</small>
      </article>
      <article class="room-settings-card task-summary-card">
        <span class="chip">任务总数</span>
        <strong>{{ tasks.length }}</strong>
        <small>成功 {{ completedCount }} 个，回退 {{ fallbackCount }} 个。</small>
      </article>
      <article class="room-settings-card task-summary-card">
        <span class="chip">当前任务</span>
        <strong>{{ currentTask ? currentTask.title : '暂无任务' }}</strong>
        <small>{{ currentTask ? taskStatusLabel(currentTask.status) : '从房间发起深度任务后会显示在这里。' }}</small>
      </article>
    </section>

    <section class="agent-console-layout task-center-layout">
      <article class="room-settings-card agent-console-thread">
        <div class="agent-console-card-header">
          <h2>任务历史</h2>
          <button class="ghost-btn compact" type="button" @click="loadTasks">刷新</button>
        </div>

        <div v-if="!tasks.length" class="agent-console-empty task-empty">
          还没有深度任务。回到房间后，把模式切到“自动”或“深度任务”，让八千代处理一个复杂问题。
        </div>

        <div v-else class="task-list">
          <article
            v-for="task in tasks"
            :key="task.id"
            class="task-card task-card-selectable"
            :class="[statusClass(task.status), { active: selectedTask?.id === task.id }]"
            role="button"
            tabindex="0"
            @click="selectTask(task)"
            @keydown.enter.prevent="selectTask(task)"
            @keydown.space.prevent="selectTask(task)"
          >
            <div class="task-card-head">
              <div>
                <span class="chip">{{ taskTypeLabel(task.type) }}</span>
                <span class="chip" :class="statusClass(task.status)">{{ taskStatusLabel(task.status) }}</span>
              </div>
              <time>{{ formatTime(task.createdAt) }}</time>
            </div>
            <h3>{{ task.title }}</h3>
            <p v-if="task.input" class="task-input">{{ task.input }}</p>
            <p v-if="taskDetail(task)" class="task-route-detail">{{ taskDetail(task) }}</p>
            <p v-if="task.result" class="task-result">{{ task.result }}</p>
            <p v-if="task.error" class="task-error">{{ task.error }}</p>
            <div v-if="task.usedTools?.length" class="task-tool-row">
              <span v-for="tool in task.usedTools" :key="`${task.id}-${tool.name || tool}`" class="chip">
                {{ tool.name || tool }}
              </span>
            </div>
            <div class="button-row">
              <button class="ghost-btn compact" type="button" @click.stop="selectTask(task)">
                查看详情
              </button>
              <button class="ghost-btn compact" type="button" @click.stop="copyTask(task)">
                {{ copiedTaskId === task.id ? '已复制' : '复制结果' }}
              </button>
              <button class="ghost-btn compact" type="button" @click.stop="rerunTask(task)">
                重新运行
              </button>
            </div>
          </article>
        </div>
      </article>

      <aside class="agent-console-side">
        <article class="room-settings-card agent-console-status-card task-detail-card">
          <div class="agent-console-card-header">
            <h2>任务详情</h2>
            <button v-if="selectedTask" class="ghost-btn compact" type="button" @click="copyTask(selectedTask)">
              {{ copiedTaskId === selectedTask.id ? '已复制' : '复制' }}
            </button>
          </div>

          <div v-if="!selectedTask" class="agent-console-empty task-empty">
            选择一个任务后可以查看步骤、工具调用和完整结果。
          </div>

          <div v-else class="task-detail">
            <div class="task-detail-title">
              <span class="chip">{{ taskTypeLabel(selectedTask.type) }}</span>
              <span class="chip" :class="statusClass(selectedTask.status)">{{ taskStatusLabel(selectedTask.status) }}</span>
              <time>{{ formatTime(selectedTask.createdAt) }}</time>
              <h3>{{ selectedTask.title }}</h3>
            </div>

            <section class="task-detail-section">
              <h4>任务输入</h4>
              <p>{{ selectedTask.input || '无输入内容' }}</p>
            </section>

            <section class="task-detail-section">
              <h4>进度步骤</h4>
              <ol class="task-step-list">
                <li v-for="step in selectedSteps" :key="step.id" :class="statusClass(step.status)">
                  <span class="task-step-dot" aria-hidden="true"></span>
                  <div>
                    <strong>{{ step.title }}</strong>
                    <small>{{ taskStatusLabel(step.status) }}{{ stepTime(step) ? ` · ${stepTime(step)}` : '' }}</small>
                    <p v-if="step.detail">{{ step.detail }}</p>
                  </div>
                </li>
              </ol>
            </section>

            <section class="task-detail-section">
              <h4>工具调用</h4>
              <div v-if="!selectedTools.length" class="task-muted-box">本次任务没有记录工具调用，或由普通聊天回退完成。</div>
              <div v-else class="task-tool-list">
                <article v-for="tool in selectedTools" :key="tool.id" class="task-tool-card">
                  <div>
                    <strong>{{ tool.name }}</strong>
                    <span class="chip" :class="statusClass(tool.status)">{{ taskStatusLabel(tool.status) }}</span>
                  </div>
                  <p v-if="tool.inputSummary">输入：{{ tool.inputSummary }}</p>
                  <p v-if="tool.outputSummary">输出：{{ tool.outputSummary }}</p>
                </article>
              </div>
            </section>

            <section class="task-detail-section">
              <h4>结果</h4>
              <p v-if="selectedTask.result" class="task-result task-detail-result">{{ selectedTask.result }}</p>
              <p v-else-if="selectedTask.error" class="task-error">{{ selectedTask.error }}</p>
              <p v-else class="task-muted-box">还没有结果。</p>
            </section>

            <div class="button-row">
              <button class="primary-btn compact" type="button" @click="rerunTask(selectedTask)">重新运行</button>
              <button class="ghost-btn compact" type="button" @click="emit('go', '/')">回到房间</button>
              <button class="ghost-btn compact" type="button" @click="emit('go', '/settings/advanced')">高级调试</button>
            </div>
          </div>
        </article>
      </aside>
    </section>
  </main>
</template>
