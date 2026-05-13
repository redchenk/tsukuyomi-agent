import { computed, onMounted, reactive, ref } from 'vue';
import {
  buildLlmProfile,
  HermesRuntimeManager,
  hermesState as hermes,
  loadHermesSettings,
  saveHermesSettings
} from '../../services/hermes';
import { applyLive2DModelSettings } from '../../services/room/live2dBridge';
import { getLocalMemoryUserKey } from '../../services/room/localMemory';
import {
  COMPUTER_CONTROL_WHITELIST,
  DATA_ACCESS_WHITELIST,
  loadSoulSettings,
  saveSoulSettings
} from '../../services/room/yachiyoSoul';
import {
  DEFAULT_GPT_SOVITS_GPT_WEIGHT,
  DEFAULT_GPT_SOVITS_SOVITS_WEIGHT,
  GPT_SOVITS_LANGUAGE_OPTIONS,
  LLM_PRESETS,
  MINIMAX_MCP_TOOLS,
  MINIMAX_TOKEN_PLAN_TOOLS,
  TTS_PRESETS
} from './settingsPresets';
import { useKnowledgeSettings } from './useKnowledgeSettings';

export function useRoomSettings(props = {}) {
  const MEMORY_DB_NAME = 'tsukuyomi-room-memory';
  const MEMORY_STORE = 'memories';
  
  const toast = reactive({ text: '', visible: false });
  const testDialog = reactive({ visible: false, target: '', status: 'idle', title: '', message: '', detail: '' });
  const memoryCount = ref(0);
  const memoryList = ref([]);
  const memoryLoading = ref(false);
  const storedUser = ref(readStoredUser());
  let toastTimer = 0;
  
  const model = reactive({ scale: 100, xOffset: 0, yOffset: 0 });
  const llm = reactive({ apiUrl: '', apiKey: '', model: '', useProxy: false, visionMode: 'auto' });
  const tts = reactive({
    enabled: false,
    provider: 'mimo',
    apiUrl: '',
    apiKey: '',
    model: 'mimo-v2.5-tts',
    voice: 'mimo_default',
    refAudioPath: '',
    promptText: '',
    textLang: 'auto',
    promptLang: 'ja',
    gptWeightPath: DEFAULT_GPT_SOVITS_GPT_WEIGHT,
    sovitsWeightPath: DEFAULT_GPT_SOVITS_SOVITS_WEIGHT,
    useProxy: false
  });
  const memory = reactive({ enabled: true, query: '', type: '', editing: null, expanded: {}, managerOpen: false });
  const mcp = reactive({
    enabled: false,
    provider: 'custom',
    endpoint: '',
    apiKey: '',
    authHeader: 'Authorization',
    apiHost: 'https://api.minimaxi.chat',
    basePath: '',
    resourceMode: 'url',
    toolAllowlist: '',
    tools: []
  });
  const soul = reactive(loadSoulSettings());
  
  const roomUser = computed(() => storedUser.value || (props.user?.id && localStorage.getItem('tsukuyomi_token') ? props.user : null));
  const visitorKey = computed(() => {
    if (roomUser.value?.id) return `user:${roomUser.value.id}`;
    return getLocalMemoryUserKey();
  });
  const canUseServerMemory = computed(() => Boolean(roomUser.value?.id && localStorage.getItem('tsukuyomi_token')));
  const memoryModeLabel = computed(() => canUseServerMemory.value ? '服务端私有记忆' : '本地浏览器记忆');
  const memoryLocationText = computed(() => canUseServerMemory.value
    ? '记忆保存在服务端 SQLite 向量记忆库，按登录用户隔离；未登录时自动退回本机 IndexedDB。'
    : '当前未登录，记忆仅保存在本机 IndexedDB，不上传服务器。');
  const hermesStatusLabel = computed(() => {
    if (!hermes.supported) return '当前平台不可用';
    if (hermes.status === 'running') return '运行中';
    if (hermes.status === 'starting') return '启动中';
    if (hermes.status === 'missing') return '待自动安装';
    if (hermes.status === 'prepared') return '已同步';
    if (hermes.status === 'disabled') return '已关闭';
    if (hermes.status === 'error') return '异常';
    return '待启动';
  });
  
  const hermesStatusHint = computed(() => {
    if (!hermes.supported) return '移动端会使用前端直连能力，桌面端才会托管本地 Hermes。';
    if (hermes.running || hermes.available) return '智能体后台已就绪，复杂任务会自动接管。';
    if (hermes.status === 'missing') return '首次使用 agent 任务时会自动安装并启动，普通聊天不受影响。';
    if (hermes.status === 'starting') return '正在准备智能体后台，普通聊天仍可继续使用。';
    if (hermes.status === 'error') return hermes.message || '后台准备失败，应用会回退到前端聊天。';
    return hermes.message || '应用会自动准备智能体后台；Hermes 不可用时会回退到前端聊天。';
  });
  const memoryTypeOptions = [
    { value: '', label: '全部类型' },
    { value: 'profile', label: '用户画像' },
    { value: 'preference', label: '偏好规则' },
    { value: 'project', label: '项目记忆' },
    { value: 'episodic', label: '事件记忆' },
    { value: 'semantic', label: '语义记忆' },
    { value: 'conversation', label: '对话片段' }
  ];
  
  function readStoredUser() {
    try {
      return JSON.parse(localStorage.getItem('tsukuyomi_user') || 'null');
    } catch (_) {
      return null;
    }
  }
  
  function readJson(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value == null ? fallback : value;
    } catch (_) {
      return fallback;
    }
  }
  
  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }
  
  function showToast(text) {
    toast.text = text;
    toast.visible = true;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.visible = false;
    }, 2200);
  }
  
  function openTestDialog(target, status, title, message, detail = '') {
    testDialog.visible = true;
    testDialog.target = target;
    testDialog.status = status;
    testDialog.title = title;
    testDialog.message = message;
    testDialog.detail = detail;
  }
  
  function closeTestDialog() {
    testDialog.visible = false;
  }
  
  function testDialogTargetLabel(target = testDialog.target) {
    if (target === 'llm') return 'LLM';
    if (target === 'tts') return 'TTS';
    if (target === 'mcp') return 'MCP';
    if (target === 'hermes') return 'Hermes Agent';
    return '连接测试';
  }
  
  function testStatusLabel(status) {
    return status === 'loading' ? '测试中' : status === 'success' ? '成功' : status === 'warning' ? '注意' : '失败';
  }
  
  function memoryAuthHeaders(extra = {}) {
    return { ...extra, Authorization: `Bearer ${localStorage.getItem('tsukuyomi_token') || ''}` };
  }
  
  function memoryTypeLabel(type) {
    return memoryTypeOptions.find((item) => item.value === type)?.label || type || '未分类';
  }

  const {
    knowledge,
    loadKnowledgeSettings,
    saveKnowledge,
    toggleKnowledgeManager,
    resetKnowledgeDraft,
    editKnowledgeEntry,
    saveKnowledgeEntry,
    deleteKnowledgeEntry,
    resetKnowledgeDefaults
  } = useKnowledgeSettings({ readJson, writeJson, showToast });
  
  function normalizeChatUrl(apiUrl, modelName) {
    let url = apiUrl || 'https://api.moonshot.cn/v1/chat/completions';
    if (/minimaxi\.com\/anthropic|\/anthropic\/v1\/messages|MiniMax-M2/i.test(`${url} ${modelName || ''}`)) {
      return url.replace(/\/$/, '').replace(/\/anthropic$/, '/anthropic/v1/messages');
    }
    if (/anthropic/i.test(`${url} ${modelName || ''}`) && !/\/v1\/messages\/?$/.test(url)) {
      return url.replace(/\/$/, '') + '/v1/messages';
    }
    const needsChatPath = /deepseek|dashscope|aliyuncs|openai|openrouter|moonshot|minimax|minimaxi|bigmodel|zhipu|siliconflow|volces|ark|groq|mistral|together|perplexity|x\.ai|generativelanguage/i.test(`${url} ${modelName || ''}`)
      && !/\/chat\/completions\/?$/.test(url);
    if (needsChatPath) url = url.replace(/\/$/, '') + '/chat/completions';
    return url;
  }
  
  function pickChatReply(data) {
    if (Array.isArray(data?.content)) {
      return data.content.filter(block => block?.type === 'text').map(block => block.text || '').join('\n').trim();
    }
    return data?.choices?.[0]?.message?.content || data?.choices?.[0]?.text || data?.message?.content || '';
  }
  
  function isMiniMaxAnthropic(apiUrl, modelName) {
    return /minimaxi\.com\/anthropic|\/anthropic\/v1\/messages|MiniMax-M2/i.test(`${apiUrl || ''} ${modelName || ''}`);
  }
  
  function isAnthropicChatApi(apiUrl, modelName) {
    return /api\.anthropic\.com|anthropic\.com\/v1\/messages|minimaxi\.com\/anthropic|\/anthropic\/v1\/messages|MiniMax-M2/i.test(`${apiUrl || ''} ${modelName || ''}`);
  }
  
  function makeChatRequestBody(modelName, messages, limit = 240, apiUrl = llm.apiUrl) {
    if (isAnthropicChatApi(apiUrl, modelName)) {
      const system = messages.filter(item => item.role === 'system').map(item => String(item.content || '')).join('\n\n');
      return {
        model: modelName || 'MiniMax-M2.7',
        system,
        messages: messages
          .filter(item => item.role !== 'system')
          .map(item => ({ role: item.role, content: String(item.content || '') })),
        max_tokens: limit,
        temperature: 1,
        stream: false
      };
    }
    const body = {
      model: modelName || 'moonshot-v1-8k',
      messages,
      temperature: 0.4
    };
    body.max_tokens = limit;
    return body;
  }
  
  function pickAudioBase64(data) {
    return data?.choices?.[0]?.message?.audio?.data
      || data?.choices?.[0]?.message?.audio
      || data?.audio?.data
      || data?.data?.audio;
  }
  
  function makeAudioBlobFromBase64(base64, type) {
    const raw = atob(String(base64 || ''));
    const bytes = new Uint8Array(raw.length);
    for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
    return new Blob([bytes], { type });
  }
  
  function makeAudioBlobFromEncoded(value, type) {
    const text = String(value || '').trim();
    if (/^[0-9a-f]+$/i.test(text) && text.length % 2 === 0) {
      const bytes = new Uint8Array(text.length / 2);
      for (let index = 0; index < bytes.length; index += 1) {
        bytes[index] = parseInt(text.slice(index * 2, index * 2 + 2), 16);
      }
      return new Blob([bytes], { type });
    }
    return makeAudioBlobFromBase64(text, type);
  }
  
  function detectTtsLanguage(text, textLang) {
    const configured = normalizeGptSovitsLang(textLang, '');
    if (configured && configured !== 'auto') return configured;
    const value = String(text || '');
    if (/[\u3040-\u30ff]/u.test(value)) return 'ja';
    if (/[\uac00-\ud7af]/u.test(value)) return 'ko';
    if (/[\u4e00-\u9fff]/u.test(value)) return 'zh';
    return 'en';
  }
  
  function ttsReadInstruction(text, textLang) {
    const lang = detectTtsLanguage(text, textLang);
    if (lang === 'ja') return '以下の日本語テキストだけを、柔らかく自然な声で朗読してください。説明、翻訳、括弧内の動作指示、舞台指示は読まないでください。';
    if (lang === 'en') return 'Read only the following English text in a soft, natural voice. Do not read explanations, translations, action cues, or stage directions.';
    if (lang === 'ko') return '다음 한국어 텍스트만 부드럽고 자연스러운 목소리로 읽어 주세요. 설명, 번역, 괄호 안의 동작 지시나 무대 지시는 읽지 마세요.';
    return '只朗读下面的中文文本，语气温柔自然。不要翻译，不要解释，不要读括号里的动作提示或舞台提示。';
  }
  
  function defaultTtsUrl(provider) {
    if (provider === 'openai' || provider === 'openai-compatible') return 'https://api.openai.com/v1/audio/speech';
    if (provider === 'elevenlabs') return 'https://api.elevenlabs.io/v1/text-to-speech';
    if (provider === 'minimax') return 'https://api.minimax.chat/v1/t2a_v2';
    if (provider === 'gpt-sovits') return 'http://localhost:9880/tts';
    return 'https://api.xiaomimimo.com/v1/chat/completions';
  }
  
  function normalizeLocalGptSovitsUrl(url) {
    const parsed = new URL(url || defaultTtsUrl('gpt-sovits'));
    if (window.location.protocol === 'https:' && parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1') {
      parsed.hostname = 'localhost';
    }
    return parsed;
  }
  
  function buildGptSovitsControlUrl(settings, pathname, params) {
    const url = normalizeLocalGptSovitsUrl(settings.apiUrl || defaultTtsUrl('gpt-sovits'));
    url.pathname = pathname;
    url.search = '';
    Object.entries(params || {}).forEach(([key, value]) => {
      if (String(value || '').trim()) url.searchParams.set(key, String(value).trim());
    });
    url.searchParams.set('_', String(Date.now()));
    return url.toString();
  }
  
  function requestLocalGptSovitsControl(url, timeout = 70000) {
    return new Promise((resolve) => {
      const image = new Image();
      const timer = window.setTimeout(() => resolve(false), timeout);
      const done = () => {
        window.clearTimeout(timer);
        resolve(true);
      };
      image.onload = done;
      image.onerror = done;
      image.src = url;
    });
  }
  
  async function ensureGptSovitsWeights(settings) {
    const gptWeightPath = settings.gptWeightPath || DEFAULT_GPT_SOVITS_GPT_WEIGHT;
    const sovitsWeightPath = settings.sovitsWeightPath || DEFAULT_GPT_SOVITS_SOVITS_WEIGHT;
    await requestLocalGptSovitsControl(buildGptSovitsControlUrl(settings, '/set_gpt_weights', { weights_path: gptWeightPath }));
    await requestLocalGptSovitsControl(buildGptSovitsControlUrl(settings, '/set_sovits_weights', { weights_path: sovitsWeightPath }));
  }
  
  function normalizeGptSovitsLang(value, fallback = 'zh') {
    const raw = String(value || '').trim().toLowerCase().replace(/_/g, '-');
    const aliases = {
      cn: 'zh',
      'zh-cn': 'zh',
      'zh-hans': 'zh',
      chinese: 'zh',
      mandarin: 'zh',
      '\u4e2d\u6587': 'zh',
      '\u6c49\u8bed': 'zh',
      '\u6f22\u8a9e': 'zh',
      jp: 'ja',
      jpn: 'ja',
      japanese: 'ja',
      '\u65e5\u8bed': 'ja',
      '\u65e5\u6587': 'ja',
      '\u65e5\u672c\u8a9e': 'ja',
      english: 'en',
      '\u82f1\u8bed': 'en',
      '\u82f1\u6587': 'en',
      cantonese: 'yue',
      '\u7ca4\u8bed': 'yue',
      '\u7cb5\u8a9e': 'yue',
      korean: 'ko',
      '\u97e9\u8bed': 'ko',
      '\u97d3\u8a9e': 'ko',
      '\u81ea\u52a8': 'auto'
    };
    const normalized = aliases[raw] || raw || fallback;
    return ['zh', 'ja', 'en', 'yue', 'ko', 'auto', 'all-zh', 'all-ja', 'all-yue', 'auto-yue'].includes(normalized)
      ? normalized.replace(/-/g, '_')
      : fallback;
  }
  
  function detectGptSovitsTextLang(text) {
    const value = String(text || '');
    if (/[\u3040-\u30ff]/u.test(value)) return 'ja';
    if (/[\uac00-\ud7af]/u.test(value)) return 'ko';
    if (/[\u4e00-\u9fff]/u.test(value)) return 'zh';
    return 'en';
  }
  
  function resolveGptSovitsTextLang(text, settings) {
    const configured = normalizeGptSovitsLang(settings.textLang || settings.model, 'auto');
    return configured === 'auto' ? detectGptSovitsTextLang(text) : configured;
  }
  
  function normalizeGptSovitsRefAudioPath(value) {
    const path = String(value || '').trim();
    if (/\u6708\u89c1\u516b\u5343\u4ee3|\u6708\u898b\u516b\u5343\u4ee3|ai\u914d\u97f3\u8bad\u7ec3|\u8d85\u65f6\u7a7a\u8f89\u591c\u59ec/.test(path)) {
      return 'E:\\visualstudio\\tts\\reference\\yachiyo_ref_ja.wav';
    }
    return path;
  }
  
  function gptSovitsPathWarning(path) {
    return /[^\x00-\x7F]/.test(String(path || ''))
      ? '参考音频路径含中文或特殊字符，GPT-SoVITS 本地 API 可能无法读取；已建议使用 E:\\visualstudio\\tts\\reference\\yachiyo_ref_ja.wav。'
      : '';
  }
  
  function compactSpeechText(text) {
    return String(text || '')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, '')
      .replace(/[，。！？、,.!?~～…—\-"'“”‘’()[\]{}<>《》【】]/g, '')
      .trim();
  }
  
  function prepareGptSovitsText(text) {
    const raw = String(text || '').trim();
    const compact = compactSpeechText(raw);
    if (compact.length > 0 && compact.length <= 2) return `${compact}\uff0c\u6211\u5728\u3002`;
    return raw || '\u55ef\uff0c\u6211\u5728\u3002';
  }
  
  function pickGptSovitsSplitMethod(text) {
    return compactSpeechText(text).length <= 4 ? 'cut0' : 'cut5';
  }
  
  function buildGptSovitsAudioUrl(text, settings) {
    const url = normalizeLocalGptSovitsUrl(settings.apiUrl || defaultTtsUrl(settings.provider));
    const speechText = prepareGptSovitsText(text);
    url.searchParams.set('text', speechText);
    url.searchParams.set('text_lang', resolveGptSovitsTextLang(speechText, settings));
    url.searchParams.set('ref_audio_path', normalizeGptSovitsRefAudioPath(settings.refAudioPath || settings.voice));
    url.searchParams.set('prompt_text', settings.promptText || '');
    url.searchParams.set('prompt_lang', normalizeGptSovitsLang(settings.promptLang, 'ja'));
    url.searchParams.set('text_split_method', pickGptSovitsSplitMethod(speechText));
    url.searchParams.set('batch_size', '1');
    url.searchParams.set('media_type', 'wav');
    url.searchParams.set('streaming_mode', 'false');
    url.searchParams.set('parallel_infer', 'true');
    return url.toString();
  }
  
  function gptSovitsTestText(settings) {
    const promptLang = normalizeGptSovitsLang(settings.promptLang, 'ja');
    const textLang = normalizeGptSovitsLang(settings.textLang || settings.model, 'auto');
    const lang = textLang === 'auto' ? promptLang : textLang;
    if (lang === 'ja') return 'こんにちは、月見八千代です。今夜の月明かりも、とても優しいですね。';
    if (lang === 'en') return 'Hello, I am Tsukimi Yachiyo. The moonlight feels gentle tonight.';
    if (lang === 'ko') return '안녕하세요, 저는 츠키미 야치요입니다. 오늘 밤 달빛도 참 부드럽네요.';
    return '你好，我是八千代辉夜姬。今晚的月光，也很温柔。';
  }
  
  function buildTtsRequest(text, settings) {
    const provider = settings.provider || 'mimo';
    const apiUrl = settings.apiUrl || defaultTtsUrl(provider);
    const voice = settings.voice || (provider === 'openai' || provider === 'openai-compatible' ? 'alloy' : 'mimo_default');
    if (provider === 'gpt-sovits') {
      return {
        apiUrl,
        options: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: String(text),
            text_lang: resolveGptSovitsTextLang(text, settings),
            ref_audio_path: normalizeGptSovitsRefAudioPath(settings.refAudioPath || settings.voice),
            prompt_text: settings.promptText || '',
            prompt_lang: normalizeGptSovitsLang(settings.promptLang, 'ja'),
            text_split_method: 'cut5',
            batch_size: 1,
            media_type: 'wav',
            streaming_mode: false,
            parallel_infer: true
          })
        }
      };
    }
    if (provider === 'mimo' || /xiaomimimo/i.test(apiUrl)) {
      return {
        apiUrl,
        jsonAudioType: 'audio/wav',
        options: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'api-key': settings.apiKey },
          body: JSON.stringify({
            model: settings.model || 'mimo-v2.5-tts',
            messages: [
              { role: 'user', content: ttsReadInstruction(text, settings.textLang) },
              { role: 'assistant', content: String(text) }
            ],
            modalities: ['audio'],
            audio: { format: 'wav', voice }
          })
        }
      };
    }
    if (provider === 'elevenlabs') {
      const baseUrl = apiUrl.replace(/\/$/, '');
      const finalUrl = /\/text-to-speech\/[^/]+/i.test(baseUrl) ? baseUrl : `${baseUrl}/${encodeURIComponent(voice || '21m00Tcm4TlvDq8ikWAM')}`;
      return {
        apiUrl: finalUrl,
        options: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'xi-api-key': settings.apiKey },
          body: JSON.stringify({ text: String(text), model_id: settings.model || 'eleven_multilingual_v2' })
        }
      };
    }
    if (provider === 'minimax') {
      return {
        apiUrl,
        jsonAudioType: 'audio/mp3',
        options: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.apiKey}` },
          body: JSON.stringify({
            model: settings.model || 'speech-02-hd',
            text: String(text),
            stream: false,
            voice_setting: { voice_id: voice || 'female-shaonv', speed: 1, vol: 1, pitch: 0 },
            audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 }
          })
        }
      };
    }
    return {
      apiUrl,
      options: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.apiKey}` },
        body: JSON.stringify({
          model: settings.model || 'tts-1',
          input: String(text),
          voice,
          response_format: 'mp3'
        })
      }
    };
  }
  
  function openMemoryDb() {
    if (!('indexedDB' in window)) return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(MEMORY_DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        const store = db.objectStoreNames.contains(MEMORY_STORE)
          ? request.transaction.objectStore(MEMORY_STORE)
          : db.createObjectStore(MEMORY_STORE, { keyPath: 'id' });
        if (!store.indexNames.contains('userKey')) store.createIndex('userKey', 'userKey', { unique: false });
        if (!store.indexNames.contains('createdAt')) store.createIndex('createdAt', 'createdAt', { unique: false });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('IndexedDB open failed'));
    });
  }
  
  function requestToPromise(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
    });
  }
  
  function txToPromise(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    });
  }
  
  async function loadMemoryCount() {
    try {
      if (canUseServerMemory.value) {
        const response = await fetch('/api/room/memory/status', {
          headers: { Authorization: `Bearer ${localStorage.getItem('tsukuyomi_token')}` }
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.success) throw new Error(result.message || `HTTP ${response.status}`);
        memoryCount.value = result.data?.count || 0;
        return;
      }
      const db = await openMemoryDb();
      if (!db) return;
      const tx = db.transaction(MEMORY_STORE, 'readonly');
      const index = tx.objectStore(MEMORY_STORE).index('userKey');
      const records = await requestToPromise(index.getAll(IDBKeyRange.only(visitorKey.value)));
      memoryCount.value = records.length;
    } catch (_) {
      memoryCount.value = 0;
    }
  }
  
  async function loadServerMemories() {
    storedUser.value = readStoredUser();
    if (!canUseServerMemory.value) {
      memoryList.value = [];
      return;
    }
    memoryLoading.value = true;
    try {
      const params = new URLSearchParams({ limit: '80' });
      if (memory.query.trim()) params.set('q', memory.query.trim());
      if (memory.type && !memory.query.trim()) params.set('type', memory.type);
      const response = await fetch(`/api/room/memory?${params}`, {
        headers: memoryAuthHeaders()
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.message || `HTTP ${response.status}`);
      memoryList.value = Array.isArray(result.data) ? result.data : [];
      memoryCount.value = memoryList.value.length || memoryCount.value;
    } catch (error) {
      showToast(`读取记忆失败：${error.message}`);
    } finally {
      memoryLoading.value = false;
    }
  }
  
  async function loadLocalMemories() {
    memoryLoading.value = true;
    try {
      const db = await openMemoryDb();
      if (!db) {
        memoryList.value = [];
        memoryCount.value = 0;
        return;
      }
      const tx = db.transaction(MEMORY_STORE, 'readonly');
      const index = tx.objectStore(MEMORY_STORE).index('userKey');
      const records = await requestToPromise(index.getAll(IDBKeyRange.only(visitorKey.value)));
      const query = memory.query.trim().toLowerCase();
      const type = memory.type.trim();
      memoryList.value = records
        .filter((item) => !type || item.type === type)
        .filter((item) => {
          if (!query) return true;
          return `${item.summary || ''}\n${item.content || ''}\n${item.visitorName || ''}`.toLowerCase().includes(query);
        })
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
        .slice(0, 80)
        .map((item) => ({
          ...item,
          type: item.type || 'conversation',
          importance: Number(item.importance ?? 0.5),
          confidence: Number(item.confidence ?? 0.8),
          tags: Array.isArray(item.tags) ? item.tags : []
        }));
      memoryCount.value = records.length;
    } catch (error) {
      showToast(`读取本地记忆失败：${error.message}`);
    } finally {
      memoryLoading.value = false;
    }
  }
  
  async function loadVisibleMemories() {
    storedUser.value = readStoredUser();
    if (canUseServerMemory.value) return loadServerMemories();
    return loadLocalMemories();
  }
  
  function loadSettings() {
    storedUser.value = readStoredUser();
    const modelSettings = readJson('roomModelSettings', {});
    model.scale = Math.round(Number(modelSettings.scale || 1) * 100);
    model.xOffset = Number(modelSettings.xOffset || 0);
    model.yOffset = Number(modelSettings.yOffset || 0);
  
    Object.assign(llm, readJson('roomLLMSettings', {}));
    Object.assign(tts, { ...tts, ...readJson('roomTTSSettings', {}) });
    if (tts.provider === 'gpt-sovits') {
      tts.useProxy = false;
      if (!tts.apiUrl || /127\.0\.0\.1/.test(tts.apiUrl)) tts.apiUrl = defaultTtsUrl('gpt-sovits');
    }
    Object.assign(memory, { enabled: true, ...readJson('roomMemorySettings', {}) });
    loadKnowledgeSettings();
    Object.assign(mcp, { ...mcp, ...readJson('roomMCPSettings', {}) });
    if (!Array.isArray(mcp.tools)) mcp.tools = [];
    Object.assign(soul, loadSoulSettings());
    loadMemoryCount();
    if (memory.managerOpen) loadVisibleMemories();
    loadHermesSettings();
    HermesRuntimeManager.getStatus().catch(() => {});
  }
  
  function syncHermesQuietly({ start = false } = {}) {
    const settings = saveHermes(false);
    const action = start ? HermesRuntimeManager.ensureReady : HermesRuntimeManager.sync;
    action(settings).catch((error) => {
      console.warn('Hermes background sync failed:', error);
    });
  }
  
  function applyMcpProvider(provider) {
    mcp.provider = provider;
    if (provider === 'minimax-global') {
      mcp.enabled = true;
      mcp.authHeader = 'Authorization';
      mcp.apiHost = 'https://api.minimaxi.chat';
      mcp.resourceMode = 'url';
      mcp.toolAllowlist = mcp.toolAllowlist || MINIMAX_MCP_TOOLS;
      showToast('已应用 MiniMax Global MCP 预设，请填写你的 MCP REST 端点和 MiniMax API Key');
    } else if (provider === 'minimax-mainland') {
      mcp.enabled = true;
      mcp.authHeader = 'Authorization';
      mcp.apiHost = 'https://api.minimax.chat';
      mcp.resourceMode = 'url';
      mcp.toolAllowlist = mcp.toolAllowlist || MINIMAX_MCP_TOOLS;
      showToast('已应用 MiniMax Mainland MCP 预设，请填写你的 MCP REST 端点和 MiniMax API Key');
    } else if (provider === 'minimax-token-plan') {
      mcp.enabled = true;
      mcp.authHeader = 'Authorization';
      mcp.endpoint = '/api/mcp/token-plan';
      mcp.apiHost = 'https://api.minimaxi.com';
      mcp.resourceMode = 'url';
      mcp.toolAllowlist = MINIMAX_TOKEN_PLAN_TOOLS;
      showToast('已应用 MiniMax Token Plan MCP 站内桥接预设');
    }
  }
  
  function saveModel() {
    writeJson('roomModelSettings', {
      scale: Number(model.scale || 100) / 100,
      xOffset: Number(model.xOffset || 0),
      yOffset: Number(model.yOffset || 0)
    });
    applyLive2DModelSettings();
    showToast('模型设置已保存，已应用到房间');
  }
  
  function resetModel() {
    model.scale = 100;
    model.xOffset = 0;
    model.yOffset = 0;
    saveModel();
  }
  
  function resetPanels() {
    localStorage.removeItem('roomPanelPositions');
    showToast('房间浮窗位置已重置');
  }
  
  function applyPreset(name) {
    const preset = LLM_PRESETS[name];
    if (!preset) return;
    llm.apiUrl = preset.apiUrl;
    llm.model = preset.model;
  }
  
  function applyTtsPreset(name) {
    const preset = TTS_PRESETS[name];
    if (!preset) return;
    tts.provider = preset.provider;
    tts.apiUrl = preset.apiUrl;
    tts.model = preset.model;
    tts.voice = preset.voice;
    if ('useProxy' in preset) tts.useProxy = Boolean(preset.useProxy);
    if ('textLang' in preset) tts.textLang = preset.textLang;
    if ('promptLang' in preset) tts.promptLang = preset.promptLang;
    if ('gptWeightPath' in preset) tts.gptWeightPath = preset.gptWeightPath;
    if ('sovitsWeightPath' in preset) tts.sovitsWeightPath = preset.sovitsWeightPath;
    if (tts.provider === 'gpt-sovits') tts.useProxy = false;
  }
  
  function saveLLM() {
    const profile = buildLlmProfile(llm);
    llm.model = profile.model;
    writeJson('roomLLMSettings', {
      apiUrl: String(llm.apiUrl || '').trim(),
      apiKey: String(llm.apiKey || '').trim(),
      model: profile.model,
      useProxy: Boolean(llm.useProxy),
      visionMode: ['auto', 'llm', 'mcp'].includes(llm.visionMode) ? llm.visionMode : 'auto'
    });
    openTestDialog(
      'llm',
      llm.apiKey ? 'success' : 'warning',
      'LLM 设置已保存',
      llm.apiKey ? 'LLM API 设置已保存到当前浏览器。' : 'LLM API 设置已保存，但还没有填写 API Key。',
      `端点：${String(llm.apiUrl || '').trim() || '未填写'}\n模型：${String(llm.model || '').trim() || '未填写'}\n请求方式：${llm.useProxy ? '服务器受限代理' : '浏览器直连'}\n图片理解策略：${llm.visionMode || 'auto'}`
    );
    showToast('LLM API 设置已保存');
    syncHermesQuietly();
  }
  
  async function testLLM() {
    saveLLM();
    if (!llm.apiKey) {
      openTestDialog('llm', 'error', 'LLM 连接测试', '请先填写 LLM API Key。', 'API Key 只保存在当前浏览器，用于直接请求你选择的模型供应商。');
      showToast('请先填写 LLM API Key');
      return;
    }
    openTestDialog('llm', 'loading', 'LLM 连接测试', llm.useProxy ? '正在通过站内受限代理请求模型供应商...' : '正在请求模型供应商...', `${llm.useProxy ? '/api/chat' : normalizeChatUrl(llm.apiUrl, llm.model)}\n模型：${llm.model || '未填写'}`);
    try {
      const response = await fetch(llm.useProxy ? '/api/chat' : normalizeChatUrl(llm.apiUrl, llm.model), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(llm.useProxy || isAnthropicChatApi(llm.apiUrl, llm.model) ? {} : { Authorization: `Bearer ${llm.apiKey}` }),
          ...(!llm.useProxy && isAnthropicChatApi(llm.apiUrl, llm.model) ? { 'x-api-key': llm.apiKey, 'anthropic-version': '2023-06-01' } : {})
        },
        body: JSON.stringify(llm.useProxy
          ? { message: '请用一句话回复连接测试。', apiKey: llm.apiKey, apiUrl: llm.apiUrl, model: llm.model }
          : makeChatRequestBody(llm.model, [{ role: 'user', content: '请用一句话回复连接测试。' }], 120, llm.apiUrl))
      });
      const raw = await response.json().catch(() => ({}));
      const data = llm.useProxy ? raw.data || raw : raw;
      if (!response.ok) throw new Error(data?.error?.message || `HTTP ${response.status}`);
      const reply = pickChatReply(data);
      openTestDialog(
        'llm',
        reply ? 'success' : 'warning',
        'LLM 连接测试',
        reply ? '连接成功，模型已返回文本。' : '连接成功，但没有解析到文本内容。',
        reply ? `模型：${data.model || llm.model || '未知'}\n回复：${reply.slice(0, 300)}` : JSON.stringify(data).slice(0, 500)
      );
      showToast(reply ? 'LLM 连接测试成功' : 'LLM 已响应，但未返回文本');
    } catch (error) {
      openTestDialog('llm', 'error', 'LLM 连接测试', '连接失败。', `${error.message}\n\n如果浏览器控制台显示 CORS，说明该供应商不允许浏览器直连，需要改用受限后端桥接。`);
      showToast(`LLM 测试失败：${error.message}`);
    }
  }
  
  function saveTTS() {
    if (tts.provider === 'gpt-sovits') {
      tts.textLang = normalizeGptSovitsLang(tts.textLang || tts.model, 'auto');
      tts.promptLang = normalizeGptSovitsLang(tts.promptLang, 'ja');
      tts.model = tts.textLang;
      tts.refAudioPath = normalizeGptSovitsRefAudioPath(tts.refAudioPath || tts.voice);
      tts.gptWeightPath = String(tts.gptWeightPath || DEFAULT_GPT_SOVITS_GPT_WEIGHT).trim();
      tts.sovitsWeightPath = String(tts.sovitsWeightPath || DEFAULT_GPT_SOVITS_SOVITS_WEIGHT).trim();
      tts.useProxy = false;
    }
    writeJson('roomTTSSettings', {
      enabled: Boolean(tts.enabled),
      provider: tts.provider || 'mimo',
      apiUrl: String(tts.apiUrl || '').trim(),
      apiKey: String(tts.apiKey || '').trim(),
      model: String(tts.model || '').trim(),
      voice: String(tts.voice || '').trim(),
      refAudioPath: String(tts.refAudioPath || '').trim(),
      promptText: String(tts.promptText || '').trim(),
      textLang: tts.provider === 'gpt-sovits' ? normalizeGptSovitsLang(tts.textLang, 'auto') : String(tts.textLang || '').trim(),
      promptLang: tts.provider === 'gpt-sovits' ? normalizeGptSovitsLang(tts.promptLang, 'ja') : String(tts.promptLang || '').trim(),
      gptWeightPath: String(tts.gptWeightPath || '').trim(),
      sovitsWeightPath: String(tts.sovitsWeightPath || '').trim(),
      useProxy: tts.provider === 'gpt-sovits' ? false : Boolean(tts.useProxy)
    });
    const localGptSovits = tts.provider === 'gpt-sovits';
    openTestDialog(
      'tts',
      tts.enabled && (tts.apiKey || localGptSovits) ? 'success' : 'warning',
      'TTS 设置已保存',
      tts.enabled
        ? (tts.apiKey || localGptSovits ? 'TTS 语音设置已保存到当前浏览器。' : 'TTS 已启用并保存，但还没有填写 API Key。')
        : 'TTS 设置已保存，当前未启用语音合成。',
      `Provider：${tts.provider || 'mimo'}\n端点：${String(tts.apiUrl || '').trim() || defaultTtsUrl(tts.provider)}\n模型/语言：${String(tts.model || tts.textLang || '').trim() || '未填写'}\n音色/参考音频：${String(tts.voice || tts.refAudioPath || '').trim() || '未填写'}\n请求方式：${tts.useProxy ? '服务器受限代理' : '浏览器直连'}${gptSovitsPathWarning(tts.refAudioPath) ? `\n提示：${gptSovitsPathWarning(tts.refAudioPath)}` : ''}`
    );
    showToast('TTS 设置已保存');
    syncHermesQuietly();
  }
  
  async function testTTS() {
    saveTTS();
    if (tts.provider !== 'gpt-sovits' && !tts.apiKey) {
      openTestDialog('tts', 'error', 'TTS 语音测试', '请先填写 TTS API Key。', 'API Key 只保存在当前浏览器，用于直接请求你选择的语音供应商。');
      showToast('请先填写 TTS API Key');
      return;
    }
    const testText = tts.provider === 'gpt-sovits'
      ? gptSovitsTestText(tts)
      : '你好，我是八千代辉夜姬。今晚的月光，也很温柔。';
    openTestDialog('tts', 'loading', 'TTS 语音测试', tts.useProxy ? '正在通过站内受限代理请求语音供应商...' : '正在请求语音供应商...', `${tts.useProxy ? '/api/tts' : (tts.apiUrl || defaultTtsUrl(tts.provider))}\nProvider：${tts.provider || 'mimo'}\n模型/语言：${tts.model || tts.textLang || '未填写'}\n音色/参考音频：${tts.voice || tts.refAudioPath || '未填写'}\n测试文本：${testText}`);
    try {
      if (tts.provider === 'gpt-sovits' && !tts.useProxy) {
        await ensureGptSovitsWeights(tts);
        const audioUrl = buildGptSovitsAudioUrl(testText, tts);
        await new Audio(audioUrl).play();
        openTestDialog('tts', 'success', 'TTS 语音测试', '已直接请求本机 GPT-SoVITS 9880 端口并开始播放。', audioUrl);
        showToast('TTS 测试成功');
        return;
      }
      const request = buildTtsRequest(testText, tts);
      const response = tts.useProxy
        ? await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: testText,
            apiKey: tts.apiKey,
            apiUrl: tts.apiUrl,
            provider: tts.provider,
            model: tts.model,
            voice: tts.voice,
            refAudioPath: tts.refAudioPath,
            promptText: tts.promptText,
            textLang: normalizeGptSovitsLang(tts.textLang, 'auto'),
            promptLang: normalizeGptSovitsLang(tts.promptLang, 'ja'),
            gptWeightPath: tts.gptWeightPath,
            sovitsWeightPath: tts.sovitsWeightPath
          })
        })
        : await fetch(request.apiUrl, request.options);
      if (!response.ok) throw new Error((await response.text()).slice(0, 160) || `HTTP ${response.status}`);
      const contentType = response.headers.get('content-type') || '';
      const blob = contentType.includes('application/json')
        ? makeAudioBlobFromEncoded(pickAudioBase64(await response.json()), request.jsonAudioType || 'audio/mp3')
        : await response.blob();
      await new Audio(URL.createObjectURL(blob)).play();
      openTestDialog('tts', 'success', 'TTS 语音测试', '连接成功，已开始播放测试语音。', `音频类型：${blob.type || contentType || '未知'}\n大小：${blob.size} bytes`);
      showToast('TTS 测试成功');
    } catch (error) {
      openTestDialog('tts', 'error', 'TTS 语音测试', '测试失败。', `${error.message}\n\n如果浏览器控制台显示 CORS，说明该供应商不允许浏览器直连，需要改用受限后端桥接。`);
      showToast(`TTS 测试失败：${error.message}`);
    }
  }
  
  function saveMemory() {
    writeJson('roomMemorySettings', { enabled: Boolean(memory.enabled) });
    loadMemoryCount();
    showToast(memory.enabled ? '长期记忆已开启' : '长期记忆已关闭');
    syncHermesQuietly();
  }
  
  async function toggleMemoryManager() {
    memory.managerOpen = !memory.managerOpen;
    if (memory.managerOpen && !memoryList.value.length && !memoryLoading.value) {
      await loadVisibleMemories();
    }
  }
  
  async function openMemoryItem(item) {
    try {
      const detail = item.content || !canUseServerMemory.value ? item : await fetchMemoryDetail(item.id);
      memory.expanded[item.id] = true;
      const index = memoryList.value.findIndex((entry) => entry.id === item.id);
      if (index >= 0) memoryList.value[index] = { ...memoryList.value[index], ...detail };
      return detail;
    } catch (error) {
      showToast(`读取原文失败：${error.message}`);
      return item;
    }
  }
  
  async function fetchMemoryDetail(id) {
    const response = await fetch(`/api/room/memory/${encodeURIComponent(id)}`, {
      headers: memoryAuthHeaders()
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.message || `HTTP ${response.status}`);
    return result.data;
  }
  
  async function editMemory(item) {
    const detail = await openMemoryItem(item);
    memory.editing = {
      id: detail.id,
      type: detail.type || 'conversation',
      summary: detail.summary || '',
      content: detail.content || '',
      importance: Number(detail.importance || 0.5),
      confidence: Number(detail.confidence || 0.8),
      tags: (detail.tags || []).join(', ')
    };
  }
  
  async function toggleMemoryContent(item) {
    if (memory.expanded[item.id]) {
      memory.expanded[item.id] = false;
      return;
    }
    await openMemoryItem(item);
  }
  
  function cancelMemoryEdit() {
    memory.editing = null;
  }
  
  async function saveMemoryEdit() {
    if (!memory.editing) return;
    try {
      if (!canUseServerMemory.value) {
        const db = await openMemoryDb();
        if (!db) throw new Error('IndexedDB 不可用');
        const existing = memoryList.value.find((item) => item.id === memory.editing.id);
        if (!existing) throw new Error('记忆不存在');
        const tx = db.transaction(MEMORY_STORE, 'readwrite');
        tx.objectStore(MEMORY_STORE).put({
          ...existing,
          type: memory.editing.type,
          summary: memory.editing.summary,
          content: memory.editing.content,
          importance: Number(memory.editing.importance),
          confidence: Number(memory.editing.confidence),
          tags: String(memory.editing.tags || '').split(',').map((item) => item.trim()).filter(Boolean),
          updatedAt: new Date().toISOString()
        });
        await txToPromise(tx);
        showToast('本地记忆已更新');
        memory.editing = null;
        await loadLocalMemories();
        return;
      }
      const response = await fetch(`/api/room/memory/${encodeURIComponent(memory.editing.id)}`, {
        method: 'PATCH',
        headers: memoryAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          type: memory.editing.type,
          summary: memory.editing.summary,
          content: memory.editing.content,
          importance: Number(memory.editing.importance),
          confidence: Number(memory.editing.confidence),
          tags: String(memory.editing.tags || '').split(',').map((item) => item.trim()).filter(Boolean)
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.message || `HTTP ${response.status}`);
      showToast('记忆已更新');
      memory.editing = null;
      await loadVisibleMemories();
    } catch (error) {
      showToast(`保存失败：${error.message}`);
    }
  }
  
  async function deleteMemoryItem(item) {
    if (!confirm('确定删除这条长期记忆吗？')) return;
    try {
      if (!canUseServerMemory.value) {
        const db = await openMemoryDb();
        if (!db) throw new Error('IndexedDB 不可用');
        const tx = db.transaction(MEMORY_STORE, 'readwrite');
        tx.objectStore(MEMORY_STORE).delete(item.id);
        await txToPromise(tx);
        showToast('本地记忆已删除');
        await loadLocalMemories();
        return;
      }
      const response = await fetch(`/api/room/memory/${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
        headers: memoryAuthHeaders()
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.message || `HTTP ${response.status}`);
      showToast('记忆已删除');
      await loadMemoryCount();
      await loadVisibleMemories();
    } catch (error) {
      showToast(`删除失败：${error.message}`);
    }
  }
  
  async function clearMemory() {
    try {
      if (canUseServerMemory.value) {
        const response = await fetch('/api/room/memory', {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${localStorage.getItem('tsukuyomi_token')}` }
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.success) throw new Error(result.message || `HTTP ${response.status}`);
        memoryCount.value = 0;
        memoryList.value = [];
        memory.editing = null;
        memory.expanded = {};
        showToast(`已清空 ${result.data?.count || 0} 条服务端记忆`);
        return;
      }
      const db = await openMemoryDb();
      if (!db) return;
      const tx = db.transaction(MEMORY_STORE, 'readwrite');
      const index = tx.objectStore(MEMORY_STORE).index('userKey');
      const records = await requestToPromise(index.getAll(IDBKeyRange.only(visitorKey.value)));
      records.forEach((record) => tx.objectStore(MEMORY_STORE).delete(record.id));
      await txToPromise(tx);
      memoryCount.value = 0;
      memoryList.value = [];
      memory.editing = null;
      memory.expanded = {};
      showToast(`已清空 ${records.length} 条本地记忆`);
    } catch (error) {
      showToast(`清空失败：${error.message}`);
    }
  }
  
  function makeMcpHeaders() {
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    const key = String(mcp.apiKey || '').trim();
    const headerName = String(mcp.authHeader || 'Authorization').trim();
    if (key && headerName) {
      headers[headerName] = /^Bearer\s+/i.test(key) || headerName.toLowerCase() !== 'authorization' ? key : `Bearer ${key}`;
    }
    return headers;
  }
  
  async function callMcp(method, params = {}) {
    const endpoint = String(mcp.endpoint || '').trim();
    if (!endpoint) throw new Error('请先填写 MCP HTTP 端点');
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: makeMcpHeaders(),
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: Date.now(),
        method,
        params
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.error) throw new Error(data?.error?.message || `HTTP ${response.status}`);
    return data.result || data;
  }
  
  function saveMCP() {
    const endpoint = String(mcp.endpoint || '').trim();
    const toolAllowlist = String(mcp.toolAllowlist || '').trim();
    writeJson('roomMCPSettings', {
      enabled: Boolean(mcp.enabled),
      provider: String(mcp.provider || 'custom'),
      endpoint,
      apiKey: String(mcp.apiKey || '').trim(),
      authHeader: String(mcp.authHeader || 'Authorization').trim() || 'Authorization',
      apiHost: String(mcp.apiHost || '').trim(),
      basePath: String(mcp.basePath || '').trim(),
      resourceMode: String(mcp.resourceMode || 'url').trim() || 'url',
      toolAllowlist,
      tools: Array.isArray(mcp.tools) ? mcp.tools : []
    });
    openTestDialog(
      'mcp',
      mcp.enabled && endpoint ? 'success' : 'warning',
      'MCP 设置已保存',
      mcp.enabled
        ? (endpoint ? 'MCP 设置已保存并启用。' : 'MCP 已启用并保存，但还没有填写端点。')
        : 'MCP 设置已保存，当前未启用。',
      `Provider：${mcp.provider || 'custom'}\n端点：${endpoint || '未填写'}\n认证头：${String(mcp.authHeader || 'Authorization').trim() || 'Authorization'}\n工具白名单：${toolAllowlist || '允许全部'}\n已发现工具：${Array.isArray(mcp.tools) ? mcp.tools.length : 0}`
    );
    showToast(mcp.enabled ? 'MCP 设置已保存并启用' : 'MCP 设置已保存（当前未启用）');
  }
  
  async function testMCP() {
    try {
      const result = await callMcp('tools/list');
      const tools = Array.isArray(result.tools) ? result.tools : [];
      mcp.tools = tools.map((tool) => ({
        name: tool.name,
        description: tool.description || '',
        inputSchema: tool.inputSchema || tool.input_schema || { type: 'object', properties: {} }
      })).filter((tool) => tool.name);
      saveMCP();
      showToast(mcp.tools.length ? `MCP 已连接，发现 ${mcp.tools.length} 个工具` : 'MCP 已连接，但未发现工具');
    } catch (error) {
      showToast(`MCP 测试失败：${error.message}`);
    }
  }
  
  async function testMCPWithDialog() {
    saveMCP();
    openTestDialog(
      'mcp',
      'loading',
      'MCP 工具测试',
      '正在请求 MCP tools/list...',
      `端点：${mcp.endpoint || '未填写'}\nProvider：${mcp.provider || 'custom'}\n启用状态：${mcp.enabled ? '已启用' : '未启用'}`
    );
    try {
      const result = await callMcp('tools/list');
      const tools = Array.isArray(result.tools) ? result.tools : [];
      mcp.tools = tools.map((tool) => ({
        name: tool.name,
        description: tool.description || '',
        inputSchema: tool.inputSchema || tool.input_schema || { type: 'object', properties: {} }
      })).filter((tool) => tool.name);
      saveMCP();
      openTestDialog(
        'mcp',
        mcp.tools.length ? 'success' : 'warning',
        'MCP 工具测试',
        mcp.tools.length ? `连接成功，发现 ${mcp.tools.length} 个工具。` : 'MCP 已响应，但未发现可用工具。',
        mcp.tools.length
          ? mcp.tools.map((tool, index) => `${index + 1}. ${tool.name}${tool.description ? ` - ${tool.description}` : ''}`).join('\n')
          : JSON.stringify(result, null, 2).slice(0, 800)
      );
      showToast(mcp.tools.length ? `MCP 已连接，发现 ${mcp.tools.length} 个工具` : 'MCP 已连接，但未发现工具');
    } catch (error) {
      openTestDialog(
        'mcp',
        'error',
        'MCP 工具测试',
        'MCP 测试失败。',
        `${error.message}\n\n请确认 MCP 端点可访问、支持 JSON-RPC tools/list，并且如果由浏览器直连则需要允许 CORS。`
      );
      showToast(`MCP 测试失败：${error.message}`);
    }
  }
  
  function hermesSettingsFromForm() {
    return {
      enabled: Boolean(hermes.enabled),
      autoStart: Boolean(hermes.autoStart),
      autoStop: Boolean(hermes.autoStop),
      fallbackEnabled: Boolean(hermes.fallbackEnabled),
      installMode: hermes.installMode || 'app-owned',
      command: hermes.command || 'hermes',
      args: hermes.args || 'gateway',
      apiBaseUrl: hermes.apiBaseUrl || 'http://127.0.0.1:8642/v1',
      healthUrl: hermes.healthUrl || 'http://127.0.0.1:8642/health',
      agentModel: hermes.agentModel || 'hermes-agent'
    };
  }
  
  function saveHermes(showMessage = true) {
    const settings = saveHermesSettings(hermesSettingsFromForm());
    if (showMessage) showToast(settings.enabled ? '智能体后台设置已保存' : '智能体后台已关闭');
    return settings;
  }

  function saveSoul(showMessage = true) {
    const settings = saveSoulSettings(soul);
    Object.assign(soul, settings);
    if (showMessage) {
      showToast(settings.enabled ? '八千代灵魂设置已保存' : '八千代灵魂已关闭');
    }
    syncHermesQuietly();
    return settings;
  }
  
  async function refreshHermes() {
    const settings = saveHermes(false);
    const snapshot = await HermesRuntimeManager.getStatus(settings);
    showToast(snapshot.running || snapshot.available ? '智能体后台运行中' : '智能体后台未运行');
  }
  
  async function syncHermes() {
    const settings = saveHermes(false);
    openTestDialog('hermes', 'loading', '准备智能体后台', '正在写入配置并准备 Hermes...', '');
    try {
      const snapshot = await HermesRuntimeManager.ensureReady(settings);
      openTestDialog(
        'hermes',
        snapshot.running || snapshot.available || snapshot.status === 'prepared' ? 'success' : 'warning',
        '准备智能体后台',
        snapshot.message || '智能体后台已准备。',
        snapshot.installed === false ? '未检测到 Hermes，首次 agent 任务会继续尝试自动安装。' : '复杂任务会自动交给 Hermes；普通聊天仍由前端完成。'
      );
      showToast(snapshot.running || snapshot.available ? '智能体后台已就绪' : '智能体后台已准备');
    } catch (error) {
      openTestDialog('hermes', 'error', '准备智能体后台', '准备失败，应用会继续使用前端聊天。', error.message || String(error));
      showToast(`智能体后台准备失败：${error.message || error}`);
    }
  }
  
  async function stopHermes() {
    const settings = saveHermes(false);
    try {
      const snapshot = await HermesRuntimeManager.stop(settings);
      openTestDialog('hermes', snapshot.running || snapshot.available ? 'warning' : 'success', '停止智能体后台', snapshot.message || '智能体后台已停止。', '');
      showToast(snapshot.running || snapshot.available ? '仍检测到外部智能体服务' : '智能体后台已停止');
    } catch (error) {
      openTestDialog('hermes', 'error', '停止智能体后台', '停止失败。', error.message || String(error));
      showToast(`智能体后台停止失败：${error.message || error}`);
    }
  }
  
  async function cleanupHermes() {
    if (!confirm('确定重置智能体后台吗？这不会删除你的 LLM/TTS 设置。')) return;
    const settings = saveHermes(false);
    try {
      const snapshot = await HermesRuntimeManager.cleanup(settings);
      openTestDialog('hermes', 'success', '重置智能体后台', snapshot.message || '智能体后台数据已清理。', '');
      showToast('智能体后台已重置');
    } catch (error) {
      openTestDialog('hermes', 'error', '重置智能体后台', '重置失败。', error.message || String(error));
      showToast(`智能体后台重置失败：${error.message || error}`);
    }
  }

  async function updateHermes() {
    saveSoul(false);
    const settings = saveHermes(false);
    openTestDialog('hermes', 'loading', '更新 Hermes Agent', '正在下载并安装最新 Hermes。更新过程中会暂时停止本应用管理的 Hermes 进程...', '');
    try {
      const snapshot = await HermesRuntimeManager.update(settings);
      openTestDialog(
        'hermes',
        snapshot.running || snapshot.available || snapshot.status === 'prepared' ? 'success' : 'warning',
        '更新 Hermes Agent',
        snapshot.message || 'Hermes 已更新到最新版本。',
        snapshot.installPath ? `当前 Hermes：${snapshot.installPath}` : '已优先使用应用数据目录里的最新 Hermes。'
      );
      showToast(snapshot.running || snapshot.available ? 'Hermes 已更新并启动' : 'Hermes 已更新');
    } catch (error) {
      openTestDialog('hermes', 'error', '更新 Hermes Agent', '更新失败。', error.message || String(error));
      showToast(`Hermes 更新失败：${error.message || error}`);
    }
  }

  onMounted(loadSettings);

  return {
    LLM_PRESETS,
    TTS_PRESETS,
    GPT_SOVITS_LANGUAGE_OPTIONS,
    toast,
    testDialog,
    memoryCount,
    memoryList,
    memoryLoading,
    model,
    llm,
    tts,
    memory,
    knowledge,
    mcp,
    hermes,
    soul,
    DATA_ACCESS_WHITELIST,
    COMPUTER_CONTROL_WHITELIST,
    memoryModeLabel,
    memoryLocationText,
    hermesStatusLabel,
    hermesStatusHint,
    memoryTypeOptions,
    loadSettings,
    defaultTtsUrl,
    gptSovitsPathWarning,
    testDialogTargetLabel,
    testStatusLabel,
    closeTestDialog,
    saveModel,
    resetModel,
    resetPanels,
    applyPreset,
    applyTtsPreset,
    saveLLM,
    testLLM,
    saveTTS,
    testTTS,
    saveMemory,
    loadVisibleMemories,
    clearMemory,
    saveKnowledge,
    toggleKnowledgeManager,
    resetKnowledgeDraft,
    editKnowledgeEntry,
    saveKnowledgeEntry,
    deleteKnowledgeEntry,
    resetKnowledgeDefaults,
    toggleMemoryManager,
    saveMemoryEdit,
    cancelMemoryEdit,
    toggleMemoryContent,
    editMemory,
    deleteMemoryItem,
    applyMcpProvider,
    saveMCP,
    testMCPWithDialog,
    saveHermes,
    saveSoul,
    refreshHermes,
    syncHermes,
    stopHermes,
    cleanupHermes,
    updateHermes,
    memoryTypeLabel
  };
}
