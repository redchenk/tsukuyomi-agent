function trimText(value) {
  return String(value ?? '').trim();
}

function normalizeProviderId(provider) {
  const raw = trimText(provider).toLowerCase().replace(/[\s_]+/g, '-');
  const aliases = {
    'openai-compatible': 'custom',
    openai: 'openai',
    openrouter: 'openrouter',
    deepseek: 'deepseek',
    moonshot: 'kimi-coding',
    kimi: 'kimi-coding',
    aliyun: 'alibaba',
    dashscope: 'alibaba',
    zhipu: 'zai',
    glm: 'zai',
    siliconflow: 'custom',
    volcengine: 'custom',
    minimax: 'minimax',
    groq: 'custom',
    mistral: 'custom',
    together: 'custom',
    perplexity: 'custom',
    xai: 'xai',
    gemini: 'gemini',
    xiaomi: 'xiaomi',
    mimo: 'xiaomi',
    'xiaomi-mimo': 'xiaomi',
    xiaomimimo: 'xiaomi',
    custom: 'custom'
  };
  return aliases[raw] || raw || 'custom';
}

export function normalizeLlmApiBaseUrl(apiUrl) {
  const url = trimText(apiUrl).replace(/\/+$/, '');
  if (!url) return '';
  return url
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/responses$/i, '')
    .replace(/\/messages$/i, '');
}

export function isUsableLlmModel(model) {
  const value = trimText(model);
  if (!value) return false;
  if (/^[./\\]+$/.test(value)) return false;
  return !['auto', 'default', 'none', 'null', 'undefined'].includes(value.toLowerCase());
}

export function defaultModelForProvider(provider, settings = {}) {
  const normalized = normalizeProviderId(provider);
  const text = `${trimText(settings.apiUrl)} ${trimText(settings.model)}`.toLowerCase();
  if (normalized === 'xiaomi' || /xiaomimimo|mimo-v2/.test(text)) return 'mimo-v2.5';
  if (normalized === 'deepseek' || /deepseek/.test(text)) return 'deepseek-v4-flash';
  if (normalized === 'openrouter') return 'openai/gpt-4o-mini';
  if (normalized === 'kimi-coding') return 'moonshot-v1-8k';
  if (normalized === 'alibaba') return 'qwen-plus';
  if (normalized === 'zai') return 'glm-4-flash';
  if (normalized === 'minimax') return 'MiniMax-M2.7';
  if (normalized === 'xai') return 'grok-3-mini';
  if (normalized === 'gemini') return 'gemini-2.0-flash';
  return 'gpt-4o-mini';
}

export function normalizeLlmModel(settings = {}, provider = inferProviderId(settings)) {
  const model = trimText(settings.model);
  return isUsableLlmModel(model) ? model : defaultModelForProvider(provider, settings);
}

function inferProviderId(settings = {}) {
  const explicit = normalizeProviderId(settings.provider || settings.id || settings.name);
  if (explicit && explicit !== 'custom') return explicit;

  const text = `${trimText(settings.apiUrl)} ${trimText(settings.model)}`.toLowerCase();
  if (/xiaomimimo|mimo-v2/.test(text)) return 'xiaomi';
  if (/openrouter/.test(text)) return 'openrouter';
  if (/deepseek/.test(text)) return 'deepseek';
  if (/moonshot|kimi/.test(text)) return 'kimi-coding';
  if (/dashscope|aliyuncs/.test(text)) return 'alibaba';
  if (/bigmodel|zhipu|glm|z\.ai/.test(text)) return 'zai';
  if (/siliconflow/.test(text)) return 'custom';
  if (/volces|ark/.test(text)) return 'custom';
  if (/minimaxi|anthropic|minimax-m2/i.test(text)) return 'minimax';
  if (/groq|mistral|together|perplexity/.test(text)) return 'custom';
  if (/x\.ai|grok/.test(text)) return 'xai';
  if (/generativelanguage|gemini/.test(text)) return 'gemini';
  if (/api\.openai\.com|openai/.test(text)) return 'openai';
  return explicit || 'custom';
}

export function isOpenAICompatibleProvider(settings = {}) {
  const text = `${trimText(settings.apiUrl)} ${trimText(settings.model)}`.toLowerCase();
  return /openai|openrouter|deepseek|moonshot|dashscope|aliyuncs|bigmodel|siliconflow|volces|ark|groq|mistral|together|perplexity|x\.ai|generativelanguage|anthropic|xiaomimimo|mimo-v2/.test(text);
}

export function buildLlmProfile(settings = {}) {
  const provider = inferProviderId(settings);
  const apiUrl = trimText(settings.apiUrl);
  const baseUrl = normalizeLlmApiBaseUrl(apiUrl);
  const apiKey = trimText(settings.apiKey);
  const model = normalizeLlmModel(settings, provider);
  const visionMode = ['auto', 'llm', 'mcp'].includes(trimText(settings.visionMode)) ? trimText(settings.visionMode) : 'auto';

  return {
    provider,
    apiUrl,
    baseUrl,
    apiKey,
    model,
    useProxy: Boolean(settings.useProxy),
    visionMode,
    compatible: isOpenAICompatibleProvider(settings)
  };
}

export function buildHermesLlmEnv(settings = {}) {
  const profile = buildLlmProfile(settings);
  const baseUrl = profile.baseUrl || profile.apiUrl;
  const env = {
    TSUKUYOMI_LLM_PROVIDER: profile.provider,
    TSUKUYOMI_LLM_API_URL: profile.apiUrl,
    TSUKUYOMI_LLM_BASE_URL: baseUrl,
    TSUKUYOMI_LLM_API_KEY: profile.apiKey,
    TSUKUYOMI_LLM_MODEL: profile.model,
    TSUKUYOMI_LLM_USE_PROXY: String(profile.useProxy),
    TSUKUYOMI_LLM_VISION_MODE: profile.visionMode,
    HERMES_INFERENCE_PROVIDER: profile.provider === 'openai' ? 'custom' : profile.provider,
    HERMES_INFERENCE_MODEL: profile.model,
    OPENAI_BASE_URL: baseUrl,
    OPENAI_API_KEY: profile.apiKey,
    OPENAI_MODEL: profile.model
  };
  const providerKeys = {
    openrouter: ['OPENROUTER_API_KEY'],
    deepseek: ['DEEPSEEK_API_KEY'],
    'kimi-coding': ['KIMI_API_KEY'],
    alibaba: ['DASHSCOPE_API_KEY'],
    zai: ['GLM_API_KEY', 'ZAI_API_KEY'],
    minimax: ['MINIMAX_API_KEY'],
    xai: ['XAI_API_KEY'],
    gemini: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    xiaomi: ['XIAOMI_API_KEY'],
    custom: ['OPENAI_API_KEY'],
    openai: ['OPENAI_API_KEY']
  };
  const providerBaseUrlKeys = {
    openrouter: ['OPENROUTER_BASE_URL'],
    deepseek: ['DEEPSEEK_BASE_URL'],
    'kimi-coding': ['KIMI_BASE_URL'],
    alibaba: ['DASHSCOPE_BASE_URL'],
    zai: ['GLM_BASE_URL'],
    minimax: ['MINIMAX_BASE_URL'],
    xai: ['XAI_BASE_URL'],
    gemini: ['GEMINI_BASE_URL'],
    xiaomi: ['XIAOMI_BASE_URL'],
    custom: ['CUSTOM_BASE_URL'],
    openai: ['OPENAI_BASE_URL']
  };
  for (const key of providerKeys[profile.provider] || []) {
    env[key] = profile.apiKey;
  }
  for (const key of providerBaseUrlKeys[profile.provider] || []) {
    env[key] = baseUrl;
  }
  return env;
}
