import { buildHermesLlmEnv, buildLlmProfile } from './adapters/llm';
import { buildMemoryProfile } from './adapters/memory';
import { buildTtsProfile } from './adapters/tts';

function trimText(value) {
  return String(value ?? '').trim();
}

function normalizeArgs(args) {
  if (Array.isArray(args)) return args.map((item) => trimText(item)).filter(Boolean);
  const value = trimText(args);
  return value ? value.split(/\s+/).filter(Boolean) : ['gateway', 'run', '--replace'];
}

function isSecretKey(key) {
  const normalized = String(key || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  return /apikey|token|secret|password|credential/.test(normalized);
}

function redactValue(value, key = '') {
  if (Array.isArray(value)) return value.map((item) => redactValue(item));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([entryKey, entryValue]) => [
        entryKey,
        isSecretKey(entryKey) ? '***' : redactValue(entryValue, entryKey)
      ])
    );
  }
  return isSecretKey(key) && value ? '***' : value;
}

export function buildHermesProfile({ llm, tts, memory, runtime = {} }) {
  const baseUrl = trimText(runtime.baseUrl) || 'http://127.0.0.1:8642/v1';
  const healthUrl = trimText(runtime.healthUrl) || 'http://127.0.0.1:8642/health';
  const homeDir = trimText(runtime.homeDir);
  const command = trimText(runtime.command) || 'hermes';
  const args = normalizeArgs(runtime.args).map((arg) => (arg === 'serve' ? 'gateway' : arg));
  const normalizedArgs = args.join(' ').toLowerCase() === 'gateway' || args.join(' ').toLowerCase() === 'gateway run'
    ? ['gateway', 'run', '--replace']
    : args;

  return {
    enabled: runtime.hermesEnabled !== false,
    installMode: trimText(runtime.installMode) || 'app-owned',
    command,
    args: normalizedArgs,
    autoStart: runtime.autoStart !== false,
    autoStop: runtime.autoStop !== false,
    homeDir,
    baseUrl,
    healthUrl,
    fallbackEnabled: runtime.fallbackEnabled !== false,
    env: {
      ...buildHermesLlmEnv(llm),
      HERMES_HOME: homeDir,
      HERMES_API_BASE_URL: baseUrl,
      HERMES_HEALTH_URL: healthUrl,
      TSUKUYOMI_APP_HOME: trimText(runtime.appHome),
      TSUKUYOMI_AGENT_MODE: trimText(runtime.agentMode) || 'hybrid',
      TSUKUYOMI_TTS_PROVIDER: tts.provider,
      TSUKUYOMI_TTS_ENDPOINT: tts.apiUrl,
      TSUKUYOMI_TTS_MODE: tts.localGptSovits ? 'local-gpt-sovits' : 'provider',
      TSUKUYOMI_MEMORY_MODE: memory.mode,
      TSUKUYOMI_MEMORY_ENABLED: String(memory.enabled)
    }
  };
}

export function buildTsukuyomiAgentConfig(input = {}) {
  const llm = buildLlmProfile(input.llm || input.roomLLMSettings || {});
  const tts = buildTtsProfile(input.tts || input.roomTTSSettings || {});
  const memory = buildMemoryProfile(input.memory || input.roomMemorySettings || {}, input.runtime || {});
  const hermes = buildHermesProfile({ llm, tts, memory, runtime: input.runtime || {} });
  const hermesModel = {
    provider: llm.provider === 'openai' ? 'custom' : llm.provider,
    default: llm.model,
    api_mode: 'chat_completions'
  };
  if (llm.baseUrl || llm.apiUrl) hermesModel.base_url = llm.baseUrl || llm.apiUrl;
  if (llm.apiKey) hermesModel.api_key = llm.apiKey;

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    model: hermesModel,
    app: {
      name: 'tsukuyomi-space-app',
      mode: 'hybrid'
    },
    llm,
    tts,
    memory,
    hermes
  };
}

export function redactConfig(config) {
  return redactValue(config);
}
