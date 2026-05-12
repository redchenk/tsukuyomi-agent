export const MESSAGE_MODES = [
  { value: 'auto', label: '自动', hint: '由八千代判断普通聊天或深度任务。' },
  { value: 'chat', label: '普通聊天', hint: '只走前端对话能力。' },
  { value: 'agent', label: '深度任务', hint: '优先调用 Hermes Agent。' },
  { value: 'vision', label: '图片分析', hint: '优先处理图片与视觉问题。' },
  { value: 'search', label: '联网搜索', hint: '优先进入搜索和工具能力。' }
];

export const ROUTE_LABELS = {
  chat: '普通聊天',
  agent: '深度任务',
  vision: '图片分析',
  search: '联网搜索',
  memory: '记忆整理'
};

export const STATUS_LABELS = {
  success: '完成',
  pending: '处理中',
  fallback: '已回退',
  error: '失败'
};

export function normalizeMessageMode(value) {
  const text = String(value || 'auto').trim();
  return MESSAGE_MODES.some((item) => item.value === text) ? text : 'auto';
}

export function routeLabel(type) {
  return ROUTE_LABELS[type] || ROUTE_LABELS.chat;
}

export function statusLabel(status) {
  return STATUS_LABELS[status] || STATUS_LABELS.success;
}

export function pendingText(type) {
  if (type === 'agent') return '八千代正在进入深度任务模式...';
  if (type === 'vision') return '八千代正在理解这张图片...';
  if (type === 'search') return '八千代正在准备联网搜索...';
  if (type === 'memory') return '八千代正在整理记忆...';
  return '八千代正在思考...';
}
