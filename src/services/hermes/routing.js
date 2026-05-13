const MEMORY_KEYWORDS = [
  /(\bmemory\b|\bremember\b|\brecall\b)/i,
  /(记住|记忆|回忆|长期记忆|偏好|下次还|以后记得)/u
];

const AGENT_KEYWORDS = [
  /(\bsearch\b|\bweb\b|\bbrowse\b|\bvision\b|\bimage\b|\bfile\b)/i,
  /(\bplan\b|\bworkflow\b|\bagent\b|\btool\b|\btools\b|\borchestrate\b)/i,
  /(\bexecute\b|\brun\b|\bcompare\b|\banalyze\b|\binspect\b|\bresearch\b)/i,
  /(联网|搜索|查找|查一下|网页|官网|最新|新闻|资料|检索)/u,
  /(计划|规划|工作流|工具|调用工具|代理|执行|运行|对比|分析|检查|调研)/u,
  /(图片理解|视觉|识图|文件|目录|代码仓库|自动完成)/u
];

const COMPUTER_CONTROL_KEYWORDS = [
  /(操控|控制|操作|打开|关闭|点击|移动|复制|粘贴|删除|运行|执行|终端|命令|文件|文件夹|键盘|鼠标|窗口|应用|浏览器|截屏|截图)/u,
  /(\bcomputer\b|\bcontrol\b|\boperate\b|\bopen\b|\bclose\b|\bclick\b|\bmove\b|\bcopy\b|\bpaste\b|\bdelete\b|\bterminal\b|\bshell\b|\bkeyboard\b|\bmouse\b|\bwindow\b|\bbrowser\b|\bscreenshot\b)/i
];

function joinText(request = {}) {
  return [
    request.kind,
    request.intent,
    request.title,
    request.message,
    request.description
  ]
    .filter(Boolean)
    .map((value) => String(value))
    .join(' ')
    .toLowerCase();
}

export function classifyTask(request = {}) {
  if (request.forceHermes) return 'agent';
  if (request.kind === 'memory' || request.needsMemory) return 'memory';
  if (
    request.kind === 'agent' ||
    request.requiresTools ||
    request.requiresPlanning ||
    request.requiresWeb ||
    request.requiresVision ||
    request.requiresFileAccess ||
    request.requiresComputerControl
  ) {
    return 'agent';
  }

  const text = joinText(request);
  if (MEMORY_KEYWORDS.some((pattern) => pattern.test(text))) return 'memory';
  if (COMPUTER_CONTROL_KEYWORDS.some((pattern) => pattern.test(text))) return 'agent';
  if (AGENT_KEYWORDS.some((pattern) => pattern.test(text))) return 'agent';
  return 'chat';
}

export function shouldUseHermes(request = {}) {
  return classifyTask(request) === 'agent';
}

export function explainRoute(request = {}) {
  const kind = classifyTask(request);
  if (kind === 'memory') return 'send transcript to memory pipeline';
  if (kind === 'agent') return 'delegate to Hermes';
  return 'keep in frontend chat path';
}
