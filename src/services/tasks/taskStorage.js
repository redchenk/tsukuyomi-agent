import { readJson, writeJson } from '../room/roomStorage';

export const TASK_HISTORY_KEY = 'tsukuyomiTaskHistory';
export const TASK_HISTORY_EVENT = 'tsukuyomi:task-history-updated';

const TASK_LIMIT = 80;

function makeId() {
  return `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function now() {
  return Date.now();
}

export function taskTypeLabel(type) {
  const labels = {
    agent: '深度任务',
    search: '联网搜索',
    vision: '图片分析',
    file: '文件任务',
    planning: '规划任务'
  };
  return labels[type] || '任务';
}

export function taskStatusLabel(status) {
  const labels = {
    pending: '等待中',
    running: '进行中',
    success: '已完成',
    error: '失败',
    fallback: '已回退'
  };
  return labels[status] || '未知';
}

export function makeTaskTitle(input = '', type = 'agent') {
  const text = String(input || '').replace(/\s+/g, ' ').trim();
  if (text) return text.length > 36 ? `${text.slice(0, 36)}...` : text;
  return taskTypeLabel(type);
}

export function readTaskHistory() {
  const history = readJson(TASK_HISTORY_KEY, []);
  return Array.isArray(history) ? history : [];
}

export function getTaskRecord(id) {
  const taskId = String(id || '');
  if (!taskId) return null;
  return readTaskHistory().find((item) => item?.id === taskId) || null;
}

export function writeTaskHistory(tasks = []) {
  const normalized = Array.isArray(tasks) ? tasks.slice(0, TASK_LIMIT) : [];
  writeJson(TASK_HISTORY_KEY, normalized);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TASK_HISTORY_EVENT));
  }
  return normalized;
}

export function saveTaskRecord(payload = {}) {
  const createdAt = Number(payload.createdAt || now());
  const record = {
    id: payload.id || makeId(),
    sourceMessageId: payload.sourceMessageId || '',
    title: payload.title || makeTaskTitle(payload.input, payload.type),
    input: String(payload.input || ''),
    result: String(payload.result || ''),
    type: payload.type || 'agent',
    status: payload.status || 'success',
    createdAt,
    updatedAt: Number(payload.updatedAt || now()),
    steps: Array.isArray(payload.steps) ? payload.steps : [],
    usedTools: Array.isArray(payload.usedTools) ? payload.usedTools : [],
    error: payload.error || '',
    metadata: payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {}
  };
  return writeTaskHistory([record, ...readTaskHistory().filter((item) => item.id !== record.id)])[0];
}

export function updateTaskRecord(id, patch = {}) {
  const taskId = String(id || '');
  if (!taskId) return null;
  const history = readTaskHistory();
  let updated = null;
  const nextHistory = history.map((item) => {
    if (item.id !== taskId) return item;
    updated = {
      ...item,
      ...patch,
      id: item.id,
      updatedAt: Number(patch.updatedAt || now()),
      steps: Array.isArray(patch.steps) ? patch.steps : item.steps || [],
      usedTools: Array.isArray(patch.usedTools) ? patch.usedTools : item.usedTools || [],
      metadata: patch.metadata && typeof patch.metadata === 'object'
        ? { ...(item.metadata || {}), ...patch.metadata }
        : item.metadata || {}
    };
    return updated;
  });
  if (!updated) return null;
  writeTaskHistory(nextHistory);
  return updated;
}

export function deleteTaskRecord(id) {
  const taskId = String(id || '');
  if (!taskId) return false;
  const history = readTaskHistory();
  const nextHistory = history.filter((item) => item.id !== taskId);
  if (nextHistory.length === history.length) return false;
  writeTaskHistory(nextHistory);
  return true;
}
