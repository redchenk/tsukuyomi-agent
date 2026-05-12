import { pathToFileURL } from 'node:url';
import { buildHermesProfile, buildTsukuyomiAgentConfig, redactConfig } from './config.js';
import { buildLlmProfile, buildHermesLlmEnv, isOpenAICompatibleProvider } from './adapters/llm.js';
import { buildTtsBridgeState, buildTtsProfile } from './adapters/tts.js';
import { buildMemoryProfile } from './adapters/memory.js';
import { classifyTask, explainRoute, shouldUseHermes } from './routing.js';
import { HermesRuntimeManager } from './runtime/hermes-runtime.js';

export {
  HermesRuntimeManager,
  buildHermesLlmEnv,
  buildHermesProfile,
  buildLlmProfile,
  buildMemoryProfile,
  buildTtsBridgeState,
  buildTtsProfile,
  buildTsukuyomiAgentConfig,
  classifyTask,
  explainRoute,
  isOpenAICompatibleProvider,
  redactConfig,
  shouldUseHermes
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const demo = buildTsukuyomiAgentConfig({
    roomLLMSettings: {
      provider: 'openrouter',
      apiUrl: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: 'demo-key',
      model: 'openai/gpt-4o-mini',
      useProxy: false,
      visionMode: 'auto'
    },
    roomTTSSettings: {
      enabled: true,
      provider: 'gpt-sovits',
      apiUrl: 'http://127.0.0.1:9880/tts',
      model: 'auto',
      voice: 'demo',
      textLang: 'auto',
      promptLang: 'ja',
      useProxy: false
    },
    roomMemorySettings: {
      enabled: true
    },
    runtime: {
      appHome: '/tmp/tsukuyomi-agent',
      homeDir: '/tmp/tsukuyomi-agent/hermes-home',
      hermesEnabled: false
    }
  });

  console.log(JSON.stringify(redactConfig(demo), null, 2));
}
