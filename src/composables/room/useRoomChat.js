import { nextTick, onBeforeUnmount, ref } from 'vue';
import { emit, listen } from '@tauri-apps/api/event';
import { defaultKnowledgeEntries } from '../../constants/room/knowledgeEntries';
import { HermesRuntimeManager } from '../../services/hermes';
import {
  MESSAGE_MODES,
  classifyMessage,
  normalizeMessageMode,
  pendingText,
  routeLabel,
  routeMessage,
  routeUsesHermes,
  statusLabel
} from '../../services/messageRouter';
import { readJson, writeJson } from '../../services/room/roomStorage';
import { SOUL_USER_MESSAGE_EVENT } from '../../services/room/yachiyoSoul';
import { getLocalMemoryUserKey, saveLocalMemory, searchLocalMemories } from '../../services/room/localMemory';
import { saveTaskRecord } from '../../services/tasks/taskStorage';

function uid() {
  return `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const CHAT_HISTORY_KEY = 'roomChatHistory';
const CHAT_HISTORY_EVENT = 'tsukuyomi:room-chat-history-updated';
const MESSAGE_MODE_KEY = 'tsukuyomiMessageMode';
export const ROOM_CHAT_DRAFT_KEY = 'tsukuyomiRoomChatDraft';
export const ROOM_CHAT_DRAFT_EVENT = 'tsukuyomi:room-chat-draft';

function isDesktopRuntime() {
  return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);
}

function stripControlTags(text) {
  return String(text || '')
    .replace(/<\|ACT:[\s\S]*?\|>/g, '')
    .replace(/<\|DELAY:\d+(?:\.\d+)?\|>/g, '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();
}

function stripLeadingActionHints(text) {
  let value = String(text || '').trim();
  const actionHintPattern = /^(?:\s*(?:[\(（][^()（）\n]{1,100}[\)）]|[\[【][^[\]【】\n]{1,100}[\]】]|\*[^*\n]{1,100}\*|(?:动作|表情|姿态|语气|神态|动作提示)\s*[:：][^\n]{1,140})\s*)+/u;
  let previous = '';
  while (value && value !== previous) {
    previous = value;
    value = value.replace(actionHintPattern, '').trimStart();
  }
  return value.trim();
}

function isActionHint(value) {
  return /(?:\u52a8\u4f5c|\u8868\u60c5|\u59ff\u6001|\u8bed\u6c14|\u795e\u6001|\u63d0\u793a|\u5fae\u7b11|\u8f7b\u7b11|\u7b11|\u70b9\u5934|\u6447\u5934|\u7728\u773c|\u4f4e\u5934|\u62ac\u5934|\u53f9\u6c14|\u9760\u8fd1|\u6c89\u9ed8|\u505c\u987f|\u51dd\u89c6|\u4f38\u624b|\u6325\u624b|\u6b6a\u5934|\u8138\u7ea2|\u8f7b\u58f0|\u5c0f\u58f0|\u6e29\u67d4\u5730|\u770b\u5411)/u.test(String(value || ''));
}

function stripActionHints(text) {
  let value = String(text || '').trim();
  const leadingActionHintPattern = /^(?:\s*(?:[\(\uFF08][^()\uFF08\uFF09\n]{1,100}[\)\uFF09]|[\[\u3010][^[\]\u3010\u3011\n]{1,100}[\]\u3011]|\*[^*\n]{1,100}\*|(?:\u52a8\u4f5c|\u8868\u60c5|\u59ff\u6001|\u8bed\u6c14|\u795e\u6001|\u52a8\u4f5c\u63d0\u793a)\s*[:\uFF1A][^\n]{1,140})\s*)+/u;
  let previous = '';
  while (value && value !== previous) {
    previous = value;
    value = value.replace(leadingActionHintPattern, '').trimStart();
  }

  return value
    .replace(/(?:^|\n)\s*(?:\u52a8\u4f5c|\u8868\u60c5|\u59ff\u6001|\u8bed\u6c14|\u795e\u6001|\u52a8\u4f5c\u63d0\u793a)\s*[:\uFF1A][^\n]{1,140}(?=\n|$)/gu, '\n')
    .replace(/[\(\uFF08]([^()\uFF08\uFF09\n]{1,80})[\)\uFF09]/gu, (match, cue) => (isActionHint(cue) ? '' : match))
    .replace(/[\[\u3010]([^[\]\u3010\u3011\n]{1,80})[\]\u3011]/gu, (match, cue) => (isActionHint(cue) ? '' : match))
    .replace(/\*([^*\n]{1,80})\*/gu, (match, cue) => (isActionHint(cue) ? '' : match))
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function cleanReply(text) {
  const cleaned = stripActionHints(stripControlTags(text));
  return cleaned || '\u55ef\uff0c\u6211\u5728\u3002';
}

function cleanTtsText(text) {
  return cleanReply(text)
    .replace(/(?:^|\n)\s*(?:動作|表情|姿勢|口調|感情|リアクション|しぐさ|ト書き)\s*[:：][^\n]{1,140}(?=\n|$)/gu, '\n')
    .replace(/[\(\uFF08]([^()\uFF08\uFF09\n]{1,80})[\)\uFF09]/gu, (match, cue) => (
      /(?:微笑|笑う|うなず|首をかしげ|見つめ|手を振|ため息|囁|近づ|照れ|沈黙|目を伏せ|表情|動作|しぐさ)/u.test(cue) ? '' : match
    ))
    .replace(/[\[\u3010]([^[\]\u3010\u3011\n]{1,80})[\]\u3011]/gu, (match, cue) => (
      /(?:微笑|笑う|うなず|首をかしげ|見つめ|手を振|ため息|囁|近づ|照れ|沈黙|目を伏せ|表情|動作|しぐさ)/u.test(cue) ? '' : match
    ))
    .replace(/\*([^*\n]{1,80})\*/gu, (match, cue) => (
      /(?:微笑|笑う|うなず|首をかしげ|見つめ|手を振|ため息|囁|近づ|照れ|沈黙|目を伏せ|表情|動作|しぐさ)/u.test(cue) ? '' : match
    ))
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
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

const DEFAULT_GPT_SOVITS_GPT_WEIGHT = 'GPT_weights_v2ProPlus/yachiyo-v2pro-e15.ckpt';
const DEFAULT_GPT_SOVITS_SOVITS_WEIGHT = 'SoVITS_weights_v2ProPlus/yachiyo-v2pro_e8_s456.pth';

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
  const shortReplies = {
    '\u55ef': '\u55ef\uff0c\u6211\u5728\u3002',
    '\u6069': '\u55ef\uff0c\u6211\u5728\u3002',
    '\u5509': '\u55ef\uff0c\u6211\u5728\u542c\u3002',
    '\u563f': '\u563f\uff0c\u6211\u5728\u3002',
    '\u55e8': '\u55e8\uff0c\u6211\u5728\u3002',
    '\u54c8': '\u54c8\uff0c\u6211\u5728\u3002',
    '\u54e6': '\u54e6\uff0c\u6211\u77e5\u9053\u4e86\u3002',
    '\u5662': '\u54e6\uff0c\u6211\u77e5\u9053\u4e86\u3002',
    '\u554a': '\u554a\uff0c\u6211\u5728\u542c\u3002',
    '\u8bf6': '\u8bf6\uff0c\u6211\u5728\u542c\u3002',
    '\u6b38': '\u8bf6\uff0c\u6211\u5728\u542c\u3002',
    '\u597d': '\u597d\u7684\u3002',
    '\u884c': '\u597d\u7684\u3002',
    '\u662f': '\u662f\u7684\u3002'
  };
  if (shortReplies[compact]) return shortReplies[compact];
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

function roomSystemPrompt() {
  return [
    '你是月见八千代，回复应保持温柔、清澈、带一点神秘感。',
    '不要把动作提示词、表情提示词或舞台指令直接写进给用户看的正文，例如不要输出“（微笑）”“【轻轻点头】”“动作：靠近”。',
    '如果确实需要驱动 Live2D 动作，只能使用 <|ACT:动作名|> 这样的控制标签；这些标签会被系统隐藏，正文只保留自然对话。'
  ].join('\n');
}

function applyActCues(text) {
  const tags = String(text || '').match(/<\|(?:ACT:[\s\S]*?|DELAY:\d+(?:\.\d+)?)\|>/g) || [];
  if (tags.length) window.dispatchEvent(new CustomEvent('tsukuyomi:room-act', { detail: { tags } }));
}

function pickReply(data) {
  return data?.choices?.[0]?.message?.content || data?.choices?.[0]?.text || data?.reply || '';
}

async function translateForJapaneseTts(text) {
  const source = cleanTtsText(text);
  if (!source) return '';
  const settings = readJson('roomLLMSettings', {});
  if (!settings.apiKey || !settings.apiUrl) {
    throw new Error('请先在 Room 设置中配置 LLM，用于把回复翻译成日文后再播放语音。');
  }
  const systemPrompt = [
    '你是给 TTS 使用的日文翻译器。',
    '把用户提供的文本翻译成自然、适合朗读的日文。',
    '只输出日文正文，不要解释，不要 Markdown，不要括号里的动作提示，不要舞台提示。',
    '如果原文含有动作、表情、姿态、语气、旁白提示，请彻底删除，只保留角色真正要说出口的话。'
  ].join('\n');

  if (settings.useProxy) {
    const result = await postJson('/api/chat', {
      message: source,
      conversation: [],
      apiKey: settings.apiKey,
      apiUrl: settings.apiUrl,
      model: settings.model,
      systemPrompt
    });
    return cleanTtsText(result.reply || '');
  }

  const response = await fetch(settings.apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.apiKey}` },
    body: JSON.stringify({
      model: settings.model || 'gpt-4o-mini',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: source }
      ],
      temperature: 0.2
    })
  });
  if (!response.ok) throw new Error(`日文翻译失败：LLM ${response.status}`);
  return cleanTtsText(pickReply(await response.json()));
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Image read failed'));
    reader.readAsDataURL(file);
  });
}

async function postJson(path, payload) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) throw new Error(result.message || `HTTP ${response.status}`);
  return result.data || {};
}

function pickAudioBase64(data) {
  return data?.choices?.[0]?.message?.audio?.data
    || data?.choices?.[0]?.message?.audio
    || data?.audio?.data
    || data?.data?.audio;
}

function makeAudioBlobFromBase64(base64, type) {
  const value = String(base64 || '').trim();
  if (!value) throw new Error('TTS response did not include audio data');
  const raw = atob(value);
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

function fallbackReply(message, image) {
  if (image) return '\u6211\u6536\u5230\u56fe\u7247\u4e86\u3002\u5982\u679c\u5f53\u524d\u6a21\u578b\u6216 MCP \u8fd8\u4e0d\u80fd\u89e3\u6790\u5b83\uff0c\u6211\u4f1a\u5148\u628a\u8fd9\u6b21\u753b\u9762\u8bb0\u5728\u5bf9\u8bdd\u91cc\u3002';
  return message ? `\u6211\u542c\u89c1\u4e86\uff1a${message}` : '\u6211\u5728\u8fd9\u91cc\u3002';
}

function compactText(value, limit = 1200) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, limit);
}

function mcpToolAllowed(settings, toolName) {
  const allowlist = String(settings.toolAllowlist || '').split(',').map((item) => item.trim()).filter(Boolean);
  return !allowlist.length || allowlist.includes(toolName);
}

function makeMcpHeaders(settings) {
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  const key = String(settings.apiKey || '').trim();
  const headerName = String(settings.authHeader || 'Authorization').trim();
  if (key && headerName) {
    headers[headerName] = /^Bearer\s+/i.test(key) || headerName.toLowerCase() !== 'authorization' ? key : `Bearer ${key}`;
  }
  return headers;
}

function mcpResultText(result) {
  if (!result) return '';
  if (typeof result === 'string') return compactText(result);
  if (Array.isArray(result.content)) {
    return compactText(result.content.map((item) => item.text || item.content || '').filter(Boolean).join('\n'));
  }
  if (result.structuredContent) return compactText(JSON.stringify(result.structuredContent));
  if (result.text) return compactText(result.text);
  return compactText(JSON.stringify(result));
}

async function callMcpTool(settings, name, args = {}) {
  if (!settings.enabled || !settings.endpoint || !mcpToolAllowed(settings, name)) return '';
  const response = await fetch(settings.endpoint, {
    method: 'POST',
    headers: makeMcpHeaders(settings),
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: Date.now(),
      method: 'tools/call',
      params: {
        name,
        arguments: args,
        meta: {
          auth: {
            api_key: settings.apiKey,
            api_host: settings.apiHost,
            base_path: settings.basePath,
            resource_mode: settings.resourceMode || 'url'
          }
        }
      }
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) throw new Error(data?.error?.message || `MCP ${response.status}`);
  return mcpResultText(data.result || data);
}

async function fetchRelevantMemories(message) {
  const memorySettings = readJson('roomMemorySettings', { enabled: true });
  if (memorySettings.enabled === false) return [];
  const token = localStorage.getItem('tsukuyomi_token') || '';
  if (!String(message || '').trim()) return [];
  if (!token) {
    const userKey = getLocalMemoryUserKey();
    return searchLocalMemories(userKey, message, { limit: 5 });
  }
  const params = new URLSearchParams({ q: String(message || '').trim(), limit: '5' });
  const response = await fetch(`/api/room/memory?${params}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) return [];
  return Array.isArray(result.data) ? result.data : [];
}

function readKnowledgeContext(message) {
  const settings = readJson('roomKnowledgeSettings', null);
  if (settings?.enabled === false) return '';
  const sourceEntries = Array.isArray(settings?.entries) && settings.entries.length
    ? settings.entries
    : defaultKnowledgeEntries();
  const query = String(message || '').toLowerCase();
  const entries = sourceEntries
    .filter((item) => item && item.enabled !== false && (item.title || item.content))
    .map((item) => ({ ...item, score: query && `${item.title || ''} ${item.tags || ''} ${item.content || ''}`.toLowerCase().includes(query) ? 2 : 1 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
  if (!entries.length) return '';
  return [
    '\u89d2\u8272\u77e5\u8bc6\u5e93\uff1a',
    ...entries.map((item, index) => `${index + 1}. ${compactText(`${item.title || ''}\uff1a${item.content || ''}`, 260)}`)
  ].join('\n');
}

function memoryContext(memories) {
  if (!memories.length) return '';
  return [
    '\u4e0e\u5f53\u524d\u7528\u6237\u76f8\u5173\u7684\u957f\u671f\u8bb0\u5fc6\uff08\u53ea\u5728\u672c\u6b21\u56de\u590d\u4e2d\u4f5c\u4e3a\u80cc\u666f\uff09\uff1a',
    ...memories.map((item, index) => `${index + 1}. [${item.type || 'memory'}] ${compactText(item.summary || item.content || '', 220)}`)
  ].join('\n');
}

function shouldUseWebSearch(message) {
  return /(\u641c\u7d22|\u67e5\u627e|\u67e5\u4e00\u4e0b|\u6700\u65b0|\u65b0\u95fb|\u7f51\u9875|\u5b98\u7f51|web|search)/i.test(String(message || ''));
}

async function buildRoomContext(message, image, llmSettings, options = {}) {
  const mcpSettings = readJson('roomMCPSettings', {});
  const context = [readKnowledgeContext(message)];
  const memories = await fetchRelevantMemories(message).catch(() => []);
  const memoryText = memoryContext(memories);
  if (memoryText) context.push(memoryText);

  if (!options.skipTools && mcpSettings.enabled && mcpSettings.endpoint) {
    if (image && (llmSettings.visionMode === 'mcp' || llmSettings.visionMode === 'auto')) {
      const imageText = await callMcpTool(mcpSettings, 'understand_image', {
        image_data: image.dataUrl,
        prompt: message || '\u8bf7\u63cf\u8ff0\u8fd9\u5f20\u56fe\u7247\uff0c\u5e76\u6307\u51fa\u548c\u5bf9\u8bdd\u76f8\u5173\u7684\u5185\u5bb9\u3002'
      }).catch(() => '');
      if (imageText) context.push(`MCP understand_image \u7ed3\u679c\uff1a\n${imageText}`);
    }
    if (!image && shouldUseWebSearch(message)) {
      const searchText = await callMcpTool(mcpSettings, 'web_search', { query: message }).catch(() => '');
      if (searchText) context.push(`MCP web_search \u7ed3\u679c\uff1a\n${searchText}`);
    }
  }

  return context.filter(Boolean).join('\n\n');
}

export function useRoomChat({ live2d }) {
  const messages = ref([]);
  const input = ref('');
  const messageMode = ref(normalizeMessageMode(localStorage.getItem(MESSAGE_MODE_KEY) || 'auto'));
  const sending = ref(false);
  const imageAttachment = ref(null);
  const messageListRef = ref(null);
  const ttsState = ref({ messageId: '', status: 'idle' });
  let ttsUrl = '';
  let currentAudio = null;
  let ttsRequestId = 0;
  let unlistenChatHistory = null;
  let disposed = false;

  function setMessageMode(mode) {
    messageMode.value = normalizeMessageMode(mode);
    localStorage.setItem(MESSAGE_MODE_KEY, messageMode.value);
  }

  function applyChatDraft(payload = {}) {
    const text = String(payload.text || payload.input || '').trim();
    const mode = normalizeMessageMode(payload.mode || messageMode.value);
    setMessageMode(mode);
    if (text) input.value = text;
    if (payload.autoSend && text && !sending.value) {
      nextTick(() => {
        if (!disposed && input.value === text) send(text);
      });
    }
  }

  function consumePendingDraft() {
    const raw = localStorage.getItem(ROOM_CHAT_DRAFT_KEY);
    if (!raw) return false;
    localStorage.removeItem(ROOM_CHAT_DRAFT_KEY);
    try {
      applyChatDraft(JSON.parse(raw));
    } catch (_) {
      applyChatDraft({ text: raw, mode: 'agent' });
    }
    return true;
  }

  function onDraftEvent(event) {
    localStorage.removeItem(ROOM_CHAT_DRAFT_KEY);
    applyChatDraft(event.detail || {});
  }

  function messageCapabilityLabel(message = {}) {
    if (!message.mode || message.role === 'user') return '';
    const status = message.status && message.status !== 'success' ? ` · ${statusLabel(message.status)}` : '';
    return `${routeLabel(message.mode)}${status}`;
  }

  function addMessage(role, content, options = {}) {
    const entry = {
      id: options.id || uid(),
      role,
      content: String(content || ''),
      image: options.image || null,
      createdAt: options.createdAt || Date.now(),
      mode: options.mode || '',
      status: options.status || (options.pending ? 'pending' : 'success'),
      pending: Boolean(options.pending),
      metadata: options.metadata || null
    };
    messages.value.push(entry);
    nextTick(() => {
      if (messageListRef.value) messageListRef.value.scrollTop = messageListRef.value.scrollHeight;
    });
    return entry;
  }

  function loadHistory() {
    const history = readJson(CHAT_HISTORY_KEY, []);
    messages.value = [];
    addMessage('system', 'Live2D is ready');
    history.forEach((message) => addMessage(message.role, message.content, {
      image: message.image || null,
      createdAt: message.createdAt || Date.now(),
      mode: message.mode || '',
      status: message.status || 'success',
      metadata: message.metadata || null
    }));
  }

  function reloadHistory() {
    loadHistory();
  }

  function syncHistoryFromStorage() {
    if (sending.value) return;
    loadHistory();
  }

  function onStorage(event) {
    if (event.key === CHAT_HISTORY_KEY) syncHistoryFromStorage();
  }

  function broadcastHistoryUpdate() {
    window.dispatchEvent(new CustomEvent(CHAT_HISTORY_EVENT));
    if (!isDesktopRuntime()) return;
    emit(CHAT_HISTORY_EVENT).catch(() => {});
  }

  function persistAssistantMessage(message, options = {}) {
    const entry = addMessage('assistant', message, {
      mode: options.mode || 'soul',
      status: options.status || 'success',
      metadata: options.metadata || { source: 'yachiyo-soul' }
    });
    const history = readJson(CHAT_HISTORY_KEY, []);
    writeJson(CHAT_HISTORY_KEY, [
      ...history,
      {
        role: 'assistant',
        content: entry.content,
        createdAt: entry.createdAt,
        mode: entry.mode,
        status: entry.status,
        metadata: entry.metadata
      }
    ].slice(-24));
    broadcastHistoryUpdate();
    return entry;
  }

  function addProactiveMessage(message, options = {}) {
    return persistAssistantMessage(message, {
      mode: options.mode || 'soul',
      status: options.status || 'success',
      metadata: {
        source: 'yachiyo-soul',
        ...(options.metadata || {})
      }
    });
  }

  async function attachImage(file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) {
      addMessage('system', '\u8bf7\u9009\u62e9\u56fe\u7247\u6587\u4ef6');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      addMessage('system', '\u56fe\u7247\u4e0d\u80fd\u8d85\u8fc7 4MB');
      return;
    }
    imageAttachment.value = { name: file.name || 'image', type: file.type, size: file.size, dataUrl: await fileToDataUrl(file) };
  }

  function clearImage() {
    imageAttachment.value = null;
  }

  function isDomEvent(value) {
    return value
      && typeof value === 'object'
      && typeof value.preventDefault === 'function'
      && typeof value.stopPropagation === 'function';
  }

  async function saveExplicitMemory(message, route) {
    const memorySettings = readJson('roomMemorySettings', { enabled: true });
    if (memorySettings.enabled === false) {
      return {
        reply: '长期记忆现在是关闭的。我可以先陪你聊，之后在记忆设置里打开再帮你保存。',
        status: 'fallback',
        reason: '长期记忆未启用',
        metadata: { memorySaved: false }
      };
    }
    const content = String(message || '').replace(/^(请)?(记住|记忆|记一下|以后记得|remember)\s*[:：]?\s*/i, '').trim() || String(message || '').trim();
    const summary = content.length > 80 ? `${content.slice(0, 80)}...` : content;
    const token = localStorage.getItem('tsukuyomi_token') || '';
    if (!token) {
      const userKey = getLocalMemoryUserKey();
      await saveLocalMemory(userKey, {
        userKey,
        type: 'preference',
        summary: summary || '用户希望保存一条记忆',
        content: content || message,
        importance: 0.7,
        confidence: 0.86,
        tags: ['explicit', 'room-agent'],
        metadata: { routeReason: route?.reason || '' }
      });
      return {
        reply: `我记住了：${summary || content}`,
        metadata: { memorySaved: true, memoryBackend: 'local' }
      };
    }
    const response = await fetch('/api/room/memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ userMessage: message, assistantReply: `我记住了：${summary || content}`, explicit: true })
    });
    if (!response.ok) throw new Error(`记忆保存失败：HTTP ${response.status}`);
    return {
      reply: `我记住了：${summary || content}`,
      metadata: { memorySaved: true, memoryBackend: 'server' }
    };
  }

  async function send(messageOverride = '') {
    if (isDomEvent(messageOverride)) messageOverride = '';
    const message = String(messageOverride || input.value || '').trim();
    const image = imageAttachment.value;
    if (!message && !image) return;
    const selectedMode = normalizeMessageMode(messageMode.value);
    const route = classifyMessage({ text: message, image, mode: selectedMode });
    const userMessage = addMessage('user', message || '\u8bf7\u770b\u8fd9\u5f20\u56fe\u7247\u3002', {
      image,
      mode: route.type,
      status: 'success',
      metadata: { selectedMode, routeReason: route.reason }
    });
    input.value = '';
    imageAttachment.value = null;
    sending.value = true;
    const typingId = uid();
    addMessage('assistant', pendingText(route.type), {
      id: typingId,
      pending: true,
      mode: route.type,
      status: 'pending',
      metadata: { selectedMode, routeReason: route.reason }
    });

    try {
      const settings = readJson('roomLLMSettings', {});
      const conversation = readJson(CHAT_HISTORY_KEY, []).slice(-12);
      const hermesSettings = readJson('roomHermesSettings', { fallbackEnabled: true });
      window.dispatchEvent(new CustomEvent(SOUL_USER_MESSAGE_EVENT, {
        detail: {
          text: message,
          hasImage: Boolean(image),
          mode: route.type,
          createdAt: userMessage.createdAt
        }
      }));
      const routeResult = await routeMessage({
        text: message,
        image,
        mode: selectedMode,
        route,
        conversation,
        settings,
        fallbackEnabled: hermesSettings.fallbackEnabled !== false,
        createRoomContext: ({ skipTools }) => buildRoomContext(message, image, settings, { skipTools }),
        runMemory: async ({ route: activeRoute }) => saveExplicitMemory(message, activeRoute),
        runAgent: async ({ route: activeRoute, roomContext }) => {
          const hermesResult = await HermesRuntimeManager.request({
            ...activeRoute.request,
            kind: 'agent',
            forceHermes: true,
            requiresTools: true,
            requiresPlanning: activeRoute.type === 'agent' || activeRoute.request.requiresPlanning,
            requiresWeb: activeRoute.type === 'search' || activeRoute.request.requiresWeb,
            requiresVision: activeRoute.type === 'vision' || activeRoute.request.requiresVision,
            message: activeRoute.request.message || (image ? '\u8bf7\u770b\u8fd9\u5f20\u56fe\u7247\u3002' : ''),
            conversation,
            image,
            roomContext,
            llmSettings: settings
          });
          if (hermesResult?.used && hermesResult.reply) {
            return {
              reply: hermesResult.reply,
              metadata: {
                model: 'hermes-agent',
                hermesRoute: hermesResult.route || activeRoute.type
              }
            };
          }
          throw new Error(hermesResult?.reason || 'Hermes 暂未接管本次任务');
        },
        runChat: async ({ route: activeRoute, roomContext }) => {
          const systemPrompt = [settings.systemPrompt || roomSystemPrompt(), roomContext].filter(Boolean).join('\n\n');
          const canUseMcpEnhancedImage = !routeUsesHermes(activeRoute.type) && roomContext && image && (settings.visionMode === 'mcp' || settings.visionMode === 'auto');
          const mcpEnhancedMessage = canUseMcpEnhancedImage
            ? `${message || '\u8bf7\u770b\u8fd9\u5f20\u56fe\u7247\u3002'}\n\n\u4e0a\u4e0b\u6587\u5df2\u5305\u542b MCP \u5bf9\u56fe\u7247\u7684\u7406\u89e3\u7ed3\u679c\uff0c\u8bf7\u7ed3\u5408\u5b83\u56de\u7b54\u3002`
            : message;
          if (settings.useProxy) {
            return postJson('/api/chat', {
              message: mcpEnhancedMessage || (image ? '\u8bf7\u770b\u8fd9\u5f20\u56fe\u7247\u3002' : ''),
              conversation,
              apiKey: settings.apiKey,
              apiUrl: settings.apiUrl,
              model: settings.model,
              systemPrompt,
              image: settings.visionMode === 'mcp' ? null : image
            });
          }
          if (settings.apiKey && settings.apiUrl) {
            const response = await fetch(settings.apiUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.apiKey}` },
              body: JSON.stringify({
                model: settings.model || 'gpt-4o-mini',
                messages: [
                  { role: 'system', content: systemPrompt },
                  ...conversation.map((item) => ({ role: item.role, content: String(item.content || '') })),
                  { role: 'user', content: mcpEnhancedMessage || (image ? '\u8bf7\u63cf\u8ff0\u8fd9\u5f20\u56fe\u7247\u3002' : '') }
                ]
              })
            });
            if (!response.ok) throw new Error(`LLM ${response.status}`);
            return { reply: pickReply(await response.json()) };
          }
          return { reply: fallbackReply(message, image) };
        }
      });
      if (routeResult.status === 'error' && !routeResult.reply) {
        throw new Error(routeResult.reason || '消息处理失败');
      }
      const raw = routeResult.reply || fallbackReply(message, image);
      applyActCues(raw);
      const reply = cleanReply(raw);
      messages.value = messages.value.filter((item) => item.id !== typingId);
      const resultType = routeResult.type || route.type;
      const resultStatus = routeResult.status || 'success';
      const taskRecord = routeUsesHermes(resultType) || resultStatus === 'fallback'
        ? saveTaskRecord({
          sourceMessageId: userMessage.id,
          title: message,
          input: image ? `${message || '\u8bf7\u770b\u8fd9\u5f20\u56fe\u7247\u3002'}\n[image: ${image.name}]` : message,
          result: reply,
          type: resultType,
          status: resultStatus,
          usedTools: routeResult.usedTools || [],
          metadata: {
            ...(routeResult.metadata || {}),
            originalMessage: message
          }
        })
        : null;
      const assistantMetadata = {
        ...(routeResult.metadata || {}),
        selectedMode,
        routeReason: routeResult.reason || route.reason,
        taskId: taskRecord?.id || ''
      };
      addMessage('assistant', reply, {
        mode: resultType,
        status: resultStatus,
        metadata: assistantMetadata
      });
      const userContent = image ? `${message || '\u8bf7\u770b\u8fd9\u5f20\u56fe\u7247\u3002'}\n[image: ${image.name}]` : message;
      const nextHistory = [
        ...conversation,
        {
          role: 'user',
          content: userContent,
          createdAt: userMessage.createdAt,
          mode: resultType,
          status: 'success',
          metadata: { selectedMode, routeReason: route.reason }
        },
        {
          role: 'assistant',
          content: reply,
          createdAt: Date.now(),
          mode: resultType,
          status: resultStatus,
          metadata: assistantMetadata
        }
      ].slice(-24);
      writeJson(CHAT_HISTORY_KEY, nextHistory);
      broadcastHistoryUpdate();
      remember(userContent, reply).catch(() => {});
      return reply;
    } catch (error) {
      messages.value = messages.value.filter((item) => item.id !== typingId);
      addMessage('system', `\u53d1\u9001\u5931\u8d25\uff1a${error.message}`);
      return '';
    } finally {
      sending.value = false;
    }
  }

  async function remember(userMessage, assistantReply) {
    const memorySettings = readJson('roomMemorySettings', { enabled: true });
    if (memorySettings.enabled === false) return;
    const token = localStorage.getItem('tsukuyomi_token') || '';
    if (!token) {
      const userKey = getLocalMemoryUserKey();
      const summary = `${String(userMessage || '').slice(0, 120)} / ${String(assistantReply || '').slice(0, 120)}`.trim();
      if (!summary) return;
      await saveLocalMemory(userKey, {
        userKey,
        type: 'conversation',
        summary,
        content: `用户：${userMessage || ''}\n八千代：${assistantReply || ''}`,
        importance: 0.5,
        confidence: 0.8,
        tags: ['conversation', 'room-agent']
      });
      return;
    }
    await fetch('/api/room/memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ userMessage, assistantReply })
    });
  }

  function stopTTS() {
    ttsRequestId += 1;
    if (currentAudio) {
      currentAudio.pause();
      currentAudio.onplay = null;
      currentAudio.onended = null;
      currentAudio.onerror = null;
      currentAudio = null;
    }
    ttsState.value = { messageId: '', status: 'idle' };
  }

  async function playTTS(text, messageId = '') {
    const settings = readJson('roomTTSSettings', {});
    if (settings.provider === 'gpt-sovits') settings.useProxy = false;
    if (!settings.enabled) {
      addMessage('system', '\u8bf7\u5148\u5728 TTS \u8bbe\u7f6e\u4e2d\u542f\u7528\u8bed\u97f3\u5408\u6210');
      return;
    }
    const directLocalGptSovits = settings.provider === 'gpt-sovits' && !settings.useProxy;
    stopTTS();
    const requestId = ttsRequestId + 1;
    ttsRequestId = requestId;
    ttsState.value = { messageId, status: 'loading' };
    try {
      if (directLocalGptSovits) {
        const ttsText = await translateForJapaneseTts(text);
        if (!ttsText) throw new Error('日文翻译结果为空，已取消语音播放。');
        await ensureGptSovitsWeights(settings);
        const audio = new Audio(buildGptSovitsAudioUrl(ttsText, { ...settings, textLang: 'ja', promptLang: settings.promptLang || 'ja' }));
        currentAudio = audio;
        audio.onplay = () => {
          ttsState.value = { messageId, status: 'playing' };
          live2d?.speak?.();
        };
        audio.onended = () => {
          if (currentAudio === audio) stopTTS();
        };
        audio.onerror = () => {
          if (currentAudio === audio) stopTTS();
          addMessage('system', 'TTS 播放失败：无法直接访问本机 GPT-SoVITS 9880 端口，请确认 API 已启动且浏览器允许访问本机服务。');
        };
        await audio.play();
        return;
      }
      const ttsText = cleanTtsText(text);
      if (!ttsText) throw new Error('TTS 文本为空，已取消语音播放。');
      const request = buildTtsRequest(ttsText, settings);
      const response = settings.useProxy
        ? await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...settings, text: ttsText })
        })
        : await fetch(request.apiUrl, request.options);
      if (!response.ok) {
        const contentType = response.headers.get('content-type') || '';
        let detail = '';
        if (contentType.includes('application/json')) {
          const payload = await response.json().catch(() => null);
          detail = payload?.message || payload?.error || '';
        } else {
          detail = await response.text().catch(() => '');
        }
        throw new Error(detail || `TTS ${response.status}`);
      }
      if (requestId !== ttsRequestId) return;
      if (ttsUrl) URL.revokeObjectURL(ttsUrl);
      const contentType = response.headers.get('content-type') || '';
      const audioBlob = !settings.useProxy && contentType.includes('application/json')
        ? makeAudioBlobFromEncoded(pickAudioBase64(await response.json()), request.jsonAudioType || 'audio/mp3')
        : await response.blob();
      ttsUrl = URL.createObjectURL(audioBlob);
      if (requestId !== ttsRequestId) {
        URL.revokeObjectURL(ttsUrl);
        ttsUrl = '';
        return;
      }
      const audio = new Audio(ttsUrl);
      currentAudio = audio;
      audio.onplay = () => {
        ttsState.value = { messageId, status: 'playing' };
        live2d?.speak?.();
      };
      audio.onended = () => {
        if (currentAudio === audio) stopTTS();
      };
      audio.onerror = () => {
        if (currentAudio === audio) stopTTS();
      };
      await audio.play();
    } catch (error) {
      if (requestId !== ttsRequestId) return;
      stopTTS();
      addMessage('system', `TTS \u64ad\u653e\u5931\u8d25\uff1a${error.message}${settings.useProxy ? '' : '\n如果浏览器提示 CORS，请在设置里启用服务器桥接或换一个允许浏览器直连的供应商。'}`);
    }
  }

  function onDrop(event) {
    const file = [...event.dataTransfer?.files || []].find((item) => /^image\//.test(item.type));
    if (!file) return;
    event.preventDefault();
    attachImage(file);
  }

  function destroy() {
    stopTTS();
    if (ttsUrl) URL.revokeObjectURL(ttsUrl);
    ttsUrl = '';
  }

  loadHistory();
  consumePendingDraft();
  window.addEventListener(CHAT_HISTORY_EVENT, syncHistoryFromStorage);
  window.addEventListener(ROOM_CHAT_DRAFT_EVENT, onDraftEvent);
  window.addEventListener('storage', onStorage);
  if (isDesktopRuntime()) {
    listen(CHAT_HISTORY_EVENT, syncHistoryFromStorage)
      .then((unlisten) => {
        if (disposed) {
          unlisten();
          return;
        }
        unlistenChatHistory = unlisten;
      })
      .catch(() => {});
  }
  onBeforeUnmount(() => {
    disposed = true;
    window.removeEventListener(CHAT_HISTORY_EVENT, syncHistoryFromStorage);
    window.removeEventListener(ROOM_CHAT_DRAFT_EVENT, onDraftEvent);
    window.removeEventListener('storage', onStorage);
    if (unlistenChatHistory) {
      unlistenChatHistory();
      unlistenChatHistory = null;
    }
  });

  return {
    messages,
    input,
    messageMode,
    messageModeOptions: MESSAGE_MODES,
    sending,
    ttsState,
    imageAttachment,
    messageListRef,
    addMessage,
    addProactiveMessage,
    setMessageMode,
    applyChatDraft,
    consumePendingDraft,
    messageCapabilityLabel,
    attachImage,
    clearImage,
    send,
    reloadHistory,
    playTTS,
    stopTTS,
    onDrop,
    destroy
  };
}
