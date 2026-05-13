import { readJson, writeJson } from './roomStorage';

export const SOUL_SETTINGS_KEY = 'roomSoulSettings';
export const SOUL_USER_MESSAGE_EVENT = 'tsukuyomi:soul-user-message';

export const DATA_ACCESS_WHITELIST = [
  {
    id: 'recent_chat',
    label: '最近对话',
    description: '仅最近 24 条房间聊天，用于保持上下文连续。'
  },
  {
    id: 'long_term_memory',
    label: '长期记忆',
    description: '只读取用户允许保存的摘要和偏好，不读取 API Key。'
  },
  {
    id: 'room_profile',
    label: '房间画像',
    description: '昵称、偏好、角色设定等用户在房间里主动填写的信息。'
  },
  {
    id: 'character_knowledge',
    label: '角色知识库',
    description: '八千代的公开设定和用户维护的知识条目。'
  },
  {
    id: 'task_records',
    label: '任务记录',
    description: '任务中心里由用户发起的 agent 任务摘要。'
  }
];

export const COMPUTER_CONTROL_WHITELIST = [
  {
    id: 'open_room',
    label: '打开房间',
    description: '切回房间页面。'
  },
  {
    id: 'open_tasks',
    label: '打开任务中心',
    description: '查看 agent 任务记录。'
  },
  {
    id: 'open_memory',
    label: '打开记忆中心',
    description: '查看和编辑长期记忆。'
  },
  {
    id: 'open_settings',
    label: '打开设置',
    description: '进入应用设置页面。'
  },
  {
    id: 'open_pet',
    label: '打开桌宠',
    description: '启动桌宠窗口。'
  },
  {
    id: 'play_tts',
    label: '播放语音',
    description: '朗读当前回复。'
  },
  {
    id: 'stop_tts',
    label: '停止语音',
    description: '停止当前 TTS 播放。'
  },
  {
    id: 'play_ambient_music',
    label: '播放舒缓背景音',
    description: '只播放本地合成的轻音乐，不访问外部媒体。'
  },
  {
    id: 'stop_ambient_music',
    label: '停止舒缓背景音',
    description: '停止当前背景音。'
  },
  {
    id: 'start_hermes',
    label: '启动 Hermes',
    description: '准备本地智能体后台。'
  },
  {
    id: 'stop_hermes',
    label: '停止 Hermes',
    description: '停止本应用管理的 Hermes 进程。'
  }
];

const DEFAULT_DATA_ACCESS_ALLOWLIST = DATA_ACCESS_WHITELIST.map((item) => item.id);
const DEFAULT_COMPUTER_CONTROL_ALLOWLIST = [
  'open_room',
  'open_tasks',
  'open_memory',
  'open_settings',
  'open_pet',
  'play_tts',
  'stop_tts',
  'play_ambient_music',
  'stop_ambient_music'
];

export const DEFAULT_SOUL_SETTINGS = {
  enabled: true,
  idleCareEnabled: true,
  idleMinutes: 20,
  minCareIntervalMinutes: 12,
  moodCareEnabled: true,
  moodMusicEnabled: true,
  proactiveTts: false,
  ambientVolume: 24,
  dataAccessAllowlist: DEFAULT_DATA_ACCESS_ALLOWLIST,
  computerControlEnabled: false,
  computerControlAllowlist: DEFAULT_COMPUTER_CONTROL_ALLOWLIST
};

const SAD_PATTERNS = [
  /心情不好|不开心|难过|想哭|委屈|崩溃|撑不住|好累|很累|太累|烦死|好烦|压力好大|焦虑|失眠|孤独|emo/i,
  /depressed|sad|anxious|anxiety|lonely|burnt\s*out|exhausted/i
];

const CRISIS_PATTERNS = [
  /不想活|活不下去|自杀|伤害自己|结束生命|想死|轻生/i,
  /suicide|kill myself|end my life|self[-\s]?harm/i
];

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function normalizeAllowlist(value, candidates, fallback) {
  const valid = new Set(candidates.map((item) => item.id));
  const source = Array.isArray(value) ? value : String(value || '').split(',');
  const normalized = source.map((item) => String(item || '').trim()).filter((item) => valid.has(item));
  return normalized.length ? [...new Set(normalized)] : [...fallback];
}

export function normalizeSoulSettings(input = {}) {
  const settings = { ...DEFAULT_SOUL_SETTINGS, ...(input || {}) };
  return {
    enabled: settings.enabled !== false,
    idleCareEnabled: settings.idleCareEnabled !== false,
    idleMinutes: clampNumber(settings.idleMinutes, 3, 180, DEFAULT_SOUL_SETTINGS.idleMinutes),
    minCareIntervalMinutes: clampNumber(settings.minCareIntervalMinutes, 5, 240, DEFAULT_SOUL_SETTINGS.minCareIntervalMinutes),
    moodCareEnabled: settings.moodCareEnabled !== false,
    moodMusicEnabled: settings.moodMusicEnabled !== false,
    proactiveTts: Boolean(settings.proactiveTts),
    ambientVolume: clampNumber(settings.ambientVolume, 0, 80, DEFAULT_SOUL_SETTINGS.ambientVolume),
    dataAccessAllowlist: normalizeAllowlist(settings.dataAccessAllowlist, DATA_ACCESS_WHITELIST, DEFAULT_DATA_ACCESS_ALLOWLIST),
    computerControlEnabled: Boolean(settings.computerControlEnabled),
    computerControlAllowlist: normalizeAllowlist(settings.computerControlAllowlist, COMPUTER_CONTROL_WHITELIST, DEFAULT_COMPUTER_CONTROL_ALLOWLIST)
  };
}

export function loadSoulSettings() {
  return normalizeSoulSettings(readJson(SOUL_SETTINGS_KEY, DEFAULT_SOUL_SETTINGS));
}

export function saveSoulSettings(settings) {
  const normalized = normalizeSoulSettings(settings);
  writeJson(SOUL_SETTINGS_KEY, normalized);
  return normalized;
}

export function buildSoulSafetyProfile(settings = loadSoulSettings()) {
  const normalized = normalizeSoulSettings(settings);
  const dataAccess = DATA_ACCESS_WHITELIST
    .filter((item) => normalized.dataAccessAllowlist.includes(item.id))
    .map((item) => ({ id: item.id, label: item.label, description: item.description }));
  const computerActions = COMPUTER_CONTROL_WHITELIST
    .filter((item) => normalized.computerControlAllowlist.includes(item.id))
    .map((item) => ({ id: item.id, label: item.label, description: item.description }));

  return {
    soulEnabled: normalized.enabled,
    proactiveCare: {
      idleCareEnabled: normalized.idleCareEnabled,
      moodCareEnabled: normalized.moodCareEnabled,
      moodMusicEnabled: normalized.moodMusicEnabled
    },
    dataAccess,
    computerControl: {
      enabled: normalized.computerControlEnabled,
      allowlist: normalized.computerControlEnabled ? computerActions : []
    },
    denied: [
      'API Key、token、password、cookie、系统钥匙串和浏览器凭据',
      '白名单外的文件系统路径、终端命令、剪贴板内容和屏幕内容',
      '未经用户明确开启的电脑操控动作',
      '任何向外部服务上传隐私数据的隐式动作'
    ]
  };
}

export function detectUserMood(text) {
  const value = String(text || '').trim();
  if (!value) return 'neutral';
  if (CRISIS_PATTERNS.some((pattern) => pattern.test(value))) return 'crisis';
  if (SAD_PATTERNS.some((pattern) => pattern.test(value))) return 'low';
  return 'neutral';
}

function randomItem(items) {
  return items[Math.floor(Math.random() * items.length)] || items[0] || '';
}

function idleCareMessage() {
  return randomItem([
    '你安静了好一会儿。要不要先喝口水、松一下肩膀？我在这里陪你。',
    '我看到房间里安静下来了。现在还好吗？如果只是想发会儿呆，也完全可以。',
    '月光还在。你离开了一会儿，我只是想确认你还好不好。'
  ]);
}

function moodCareMessage(mood) {
  if (mood === 'crisis') {
    return '我听见你现在可能很痛。先不要一个人扛着，好吗？如果你有伤害自己的可能，请立刻联系身边可信任的人，或拨打当地紧急求助电话。我会先陪你把这一分钟撑过去。';
  }
  return randomItem([
    '我感觉你现在有点难受。先不用急着解释，慢慢呼吸一下。我给你放一小段很轻的声音，陪你把心放下来。',
    '辛苦了。今天可能真的不容易。你可以把话丢给我，我会认真接住。',
    '如果心里很乱，就先别急着解决所有事。我们先把这一刻变得轻一点。'
  ]);
}

function routeIsRoom() {
  if (typeof document === 'undefined') return true;
  return document.documentElement.dataset.routeMode === 'room';
}

function createAmbientPlayer() {
  let context = null;
  let nodes = [];
  let stopTimer = 0;

  function stop() {
    if (stopTimer) {
      window.clearTimeout(stopTimer);
      stopTimer = 0;
    }
    nodes.forEach((node) => {
      try {
        node.stop?.();
      } catch (_) {
        // Already stopped.
      }
      try {
        node.disconnect?.();
      } catch (_) {
        // Already disconnected.
      }
    });
    nodes = [];
    if (context) {
      context.close?.().catch(() => {});
      context = null;
    }
  }

  async function play(settings = loadSoulSettings()) {
    if (typeof window === 'undefined') return false;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return false;
    stop();
    context = new AudioContextClass();
    if (context.state === 'suspended') await context.resume().catch(() => {});

    const master = context.createGain();
    const volume = clampNumber(settings.ambientVolume, 0, 80, DEFAULT_SOUL_SETTINGS.ambientVolume) / 100;
    master.gain.setValueAtTime(0.0001, context.currentTime);
    master.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume * 0.22), context.currentTime + 1.2);
    master.connect(context.destination);
    nodes.push(master);

    const frequencies = [261.63, 329.63, 392.0, 523.25];
    frequencies.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = index === 3 ? 'triangle' : 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.value = index === 3 ? 0.03 : 0.045;
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start(context.currentTime + index * 0.08);
      nodes.push(oscillator, gain);
    });

    stopTimer = window.setTimeout(stop, 45000);
    return true;
  }

  return { play, stop };
}

export function createYachiyoSoul({ chat, panels } = {}) {
  const ambient = createAmbientPlayer();
  let started = false;
  let intervalId = 0;
  let lastActivityAt = Date.now();
  let lastIdleCareAt = 0;
  let lastMoodCareAt = 0;

  function settings() {
    return loadSoulSettings();
  }

  function markActivity() {
    lastActivityAt = Date.now();
  }

  function openChatPanel() {
    panels?.openPanel?.('chatPanel');
  }

  async function addSoulMessage(content, metadata = {}) {
    const current = settings();
    if (!current.enabled || !routeIsRoom()) return null;
    const message = chat?.addProactiveMessage
      ? chat.addProactiveMessage(content, { mode: 'soul', metadata })
      : chat?.addMessage?.('assistant', content, { mode: 'soul', metadata });
    openChatPanel();
    if (current.proactiveTts && message?.id) {
      await chat?.playTTS?.(content, message.id).catch(() => {});
    }
    return message;
  }

  async function careForMood(text) {
    const current = settings();
    if (!current.enabled || !current.moodCareEnabled) return;
    const mood = detectUserMood(text);
    if (mood === 'neutral') return;
    const now = Date.now();
    if (now - lastMoodCareAt < Math.max(5, current.minCareIntervalMinutes) * 60 * 1000) return;
    lastMoodCareAt = now;
    await addSoulMessage(moodCareMessage(mood), { soulTrigger: 'mood', mood });
    if (current.moodMusicEnabled && current.computerControlAllowlist.includes('play_ambient_music')) {
      ambient.play(current).catch(() => {});
    }
  }

  function checkIdleCare() {
    const current = settings();
    if (!current.enabled || !current.idleCareEnabled || !routeIsRoom()) return;
    const now = Date.now();
    const idleMs = Math.max(3, current.idleMinutes) * 60 * 1000;
    const careIntervalMs = Math.max(5, current.minCareIntervalMinutes) * 60 * 1000;
    if (now - lastActivityAt < idleMs) return;
    if (now - lastIdleCareAt < careIntervalMs) return;
    lastIdleCareAt = now;
    addSoulMessage(idleCareMessage(), { soulTrigger: 'idle' }).catch(() => {});
  }

  function onUserMessage(event) {
    markActivity();
    careForMood(event.detail?.text || '').catch(() => {});
  }

  function start() {
    if (started || typeof window === 'undefined') return;
    started = true;
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((name) => {
      window.addEventListener(name, markActivity, { passive: true });
    });
    window.addEventListener(SOUL_USER_MESSAGE_EVENT, onUserMessage);
    intervalId = window.setInterval(checkIdleCare, 30000);
  }

  function destroy() {
    if (!started || typeof window === 'undefined') return;
    started = false;
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((name) => {
      window.removeEventListener(name, markActivity);
    });
    window.removeEventListener(SOUL_USER_MESSAGE_EVENT, onUserMessage);
    if (intervalId) {
      window.clearInterval(intervalId);
      intervalId = 0;
    }
    ambient.stop();
  }

  return { start, destroy, markActivity, stopAmbient: ambient.stop };
}
