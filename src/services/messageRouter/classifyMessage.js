import { classifyTask } from '../hermes/routing';
import { normalizeMessageMode } from './types';

function textIncludes(pattern, text) {
  return pattern.test(String(text || ''));
}

export function buildAgentRouteRequest(text = '', image = null, mode = 'auto') {
  const rawText = String(text || '').trim();
  const forceCommand = /^\/agent\b/i.test(rawText);
  const content = forceCommand ? rawText.replace(/^\/agent\b\s*/i, '').trim() : rawText;
  const normalizedMode = normalizeMessageMode(mode);
  const requiresVision = Boolean(image) || textIncludes(/(图片|图像|识别|分析|视觉|vision|image)/i, rawText);
  const requiresWeb = textIncludes(/(搜索|查找|查一下|最新|新闻|网页|官网|联网|web|search|browse)/i, rawText);
  const requiresPlanning = textIncludes(/(计划|规划|步骤|工作流|拆解|方案|plan|workflow)/i, rawText);
  const requiresTools = textIncludes(/(工具|调用|执行|agent|tool|execute|run)/i, rawText);
  const requiresComputerControl = textIncludes(/(操控|控制|操作|打开|关闭|点击|移动|复制|粘贴|删除|运行|执行|终端|命令|文件|文件夹|键盘|鼠标|窗口|应用|浏览器|截屏|截图|\bcomputer\b|\bcontrol\b|\boperate\b|\bopen\b|\bclose\b|\bclick\b|\bterminal\b|\bshell\b|\bkeyboard\b|\bmouse\b|\bwindow\b|\bbrowser\b|\bscreenshot\b)/i, rawText);

  return {
    message: content || rawText,
    forceHermes: forceCommand || normalizedMode === 'agent' || normalizedMode === 'search' || normalizedMode === 'vision',
    requiresVision: normalizedMode === 'vision' || requiresVision,
    requiresWeb: normalizedMode === 'search' || requiresWeb,
    requiresPlanning: normalizedMode === 'agent' || requiresPlanning,
    requiresTools: normalizedMode === 'agent' || normalizedMode === 'search' || requiresTools || requiresComputerControl,
    requiresComputerControl
  };
}

export function classifyMessage({ text = '', image = null, mode = 'auto' } = {}) {
  const normalizedMode = normalizeMessageMode(mode);
  const request = buildAgentRouteRequest(text, image, normalizedMode);

  if (normalizedMode === 'chat') {
    return {
      type: 'chat',
      mode: normalizedMode,
      reason: '用户选择普通聊天',
      request: { ...request, forceHermes: false, requiresTools: false, requiresPlanning: false, requiresWeb: false }
    };
  }
  if (normalizedMode === 'agent') return { type: 'agent', mode: normalizedMode, reason: '用户选择深度任务', request };
  if (normalizedMode === 'vision') return { type: 'vision', mode: normalizedMode, reason: '用户选择图片分析', request };
  if (normalizedMode === 'search') return { type: 'search', mode: normalizedMode, reason: '用户选择联网搜索', request };
  if (image) return { type: 'vision', mode: normalizedMode, reason: '消息包含图片', request };

  const kind = classifyTask(request);
  if (kind === 'memory') return { type: 'memory', mode: normalizedMode, reason: '消息涉及记忆', request };
  if (kind === 'agent') {
    if (request.requiresWeb) return { type: 'search', mode: normalizedMode, reason: '消息需要联网或检索', request };
    if (request.requiresVision) return { type: 'vision', mode: normalizedMode, reason: '消息需要视觉能力', request };
    return { type: 'agent', mode: normalizedMode, reason: '消息需要规划、工具或复杂处理', request };
  }
  return { type: 'chat', mode: normalizedMode, reason: '普通对话', request };
}

export function routeUsesHermes(type) {
  return ['agent', 'vision', 'search'].includes(type);
}
