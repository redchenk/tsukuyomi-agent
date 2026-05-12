function trimText(value) {
  return String(value ?? '').trim();
}

function normalizeProviderId(provider) {
  const raw = trimText(provider).toLowerCase().replace(/[\s_]+/g, '-');
  const aliases = {
    'openai-compatible': 'openai-compatible',
    openai: 'openai',
    openrouter: 'openrouter',
    deepseek: 'deepseek',
    moonshot: 'moonshot',
    aliyun: 'aliyun',
    zhipu: 'zhipu',
    siliconflow: 'siliconflow',
    volcengine: 'volcengine',
    minimax: 'minimax',
    groq: 'groq',
    mistral: 'mistral',
    together: 'together',
    perplexity: 'perplexity',
    xai: 'xai',
    gemini: 'gemini',
    custom: 'custom'
  };
  return aliases[raw] || raw || 'custom';
}

function inferProviderId(settings = {}) {
  const explicit = normalizeProviderId(settings.provider || settings.id || settings.name);
  if (explicit && explicit !== 'custom') return explicit;

  const text = `${trimText(settings.apiUrl)} ${trimText(settings.model)}`.toLowerCase();
  if (/openrouter/.test(text)) return 'openrouter';
  if (/deepseek/.test(text)) return 'deepseek';
  if (/moonshot/.test(text)) return 'moonshot';
  if (/dashscope|aliyuncs/.test(text)) return 'aliyun';
  if (/bigmodel|zhipu/.test(text)) return 'zhipu';
  if (/siliconflow/.test(text)) return 'siliconflow';
  if (/volces|ark/.test(text)) return 'volcengine';
  if (/minimaxi|anthropic|MiniMax-M2/i.test(text)) return 'minimax';
  if (/groq/.test(text)) return 'groq';
  if (/mistral/.test(text)) return 'mistral';
  if (/together/.test(text)) return 'together';
  if (/perplexity/.test(text)) return 'perplexity';
  if (/x\.ai|grok/.test(text)) return 'xai';
  if (/generativelanguage|gemini/.test(text)) return 'gemini';
  if (/api\.openai\.com|openai/.test(text)) return 'openai';
  return explicit || 'custom';
}

export function isOpenAICompatibleProvider(settings = {}) {
  const text = `${trimText(settings.apiUrl)} ${trimText(settings.model)}`.toLowerCase();
  return /openai|openrouter|deepseek|moonshot|dashscope|aliyuncs|bigmodel|siliconflow|volces|ark|groq|mistral|together|perplexity|x\.ai|generativelanguage|anthropic/.test(text);
}

export function buildLlmProfile(settings = {}) {
  const provider = inferProviderId(settings);
  const apiUrl = trimText(settings.apiUrl);
  const apiKey = trimText(settings.apiKey);
  const model = trimText(settings.model);
  const visionMode = ['auto', 'llm', 'mcp'].includes(trimText(settings.visionMode)) ? trimText(settings.visionMode) : 'auto';

  return {
    provider,
    apiUrl,
    apiKey,
    model,
    useProxy: Boolean(settings.useProxy),
    visionMode,
    compatible: isOpenAICompatibleProvider(settings)
  };
}

export function buildHermesLlmEnv(settings = {}) {
  const profile = buildLlmProfile(settings);
  return {
    TSUKUYOMI_LLM_PROVIDER: profile.provider,
    TSUKUYOMI_LLM_API_URL: profile.apiUrl,
    TSUKUYOMI_LLM_API_KEY: profile.apiKey,
    TSUKUYOMI_LLM_MODEL: profile.model,
    TSUKUYOMI_LLM_USE_PROXY: String(profile.useProxy),
    TSUKUYOMI_LLM_VISION_MODE: profile.visionMode,
    OPENAI_BASE_URL: profile.apiUrl,
    OPENAI_API_KEY: profile.apiKey,
    OPENAI_MODEL: profile.model
  };
}
