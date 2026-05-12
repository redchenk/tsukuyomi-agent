<script setup>
import { computed, reactive, ref } from 'vue';
import { writeJson } from '../../services/room/roomStorage';

const ONBOARDING_KEY = 'tsukuyomi_onboarding_done';

const emit = defineEmits(['go']);

const step = ref(0);
const preferences = reactive({
  usage: 'full',
  llmProvider: 'deepseek',
  apiKey: '',
  apiUrl: 'https://api.deepseek.com/chat/completions',
  model: 'deepseek-v4-flash',
  ttsMode: 'none',
  memoryMode: 'local'
});

const steps = [
  '欢迎',
  '使用方式',
  '对话模型',
  '语音',
  '记忆',
  '完成'
];

const providerPresets = {
  openai: { label: 'OpenAI', apiUrl: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini' },
  openrouter: { label: 'OpenRouter', apiUrl: 'https://openrouter.ai/api/v1/chat/completions', model: 'openai/gpt-4o-mini' },
  deepseek: { label: 'DeepSeek', apiUrl: 'https://api.deepseek.com/chat/completions', model: 'deepseek-v4-flash' },
  xiaomi: { label: '小米 MiMo', apiUrl: 'https://api.xiaomimimo.com/v1/chat/completions', model: 'mimo-v2.5' },
  aliyun: { label: '阿里云百炼', apiUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', model: 'qwen-plus' },
  custom: { label: '自定义', apiUrl: '', model: '' }
};

const currentTitle = computed(() => steps[step.value] || steps[0]);
const isLastStep = computed(() => step.value >= steps.length - 1);

function applyProvider(name) {
  const preset = providerPresets[name];
  if (!preset) return;
  preferences.llmProvider = name;
  preferences.apiUrl = preset.apiUrl;
  preferences.model = preset.model;
}

function next() {
  if (isLastStep.value) {
    finish();
    return;
  }
  step.value += 1;
}

function back() {
  step.value = Math.max(0, step.value - 1);
}

function markDone() {
  localStorage.setItem(ONBOARDING_KEY, 'true');
  window.dispatchEvent(new CustomEvent('tsukuyomi:onboarding-complete'));
}

function skip() {
  markDone();
  emit('go', '/');
}

function finish() {
  if (preferences.apiUrl || preferences.apiKey || preferences.model) {
    writeJson('roomLLMSettings', {
      apiUrl: String(preferences.apiUrl || '').trim(),
      apiKey: String(preferences.apiKey || '').trim(),
      model: String(preferences.model || '').trim(),
      useProxy: false,
      visionMode: 'auto'
    });
  }

  if (preferences.ttsMode === 'provider') {
    writeJson('roomTTSSettings', {
      enabled: true,
      provider: 'mimo',
      apiUrl: 'https://api.xiaomimimo.com/v1/chat/completions',
      apiKey: '',
      model: 'mimo-v2.5-tts',
      voice: 'mimo_default',
      useProxy: false
    });
  } else if (preferences.ttsMode === 'gpt-sovits') {
    writeJson('roomTTSSettings', {
      enabled: true,
      provider: 'gpt-sovits',
      apiUrl: 'http://localhost:9880/tts',
      apiKey: '',
      model: 'auto',
      voice: '',
      textLang: 'auto',
      promptLang: 'ja',
      useProxy: false
    });
  } else {
    writeJson('roomTTSSettings', { enabled: false });
  }

  writeJson('roomMemorySettings', { enabled: preferences.memoryMode !== 'off' });
  writeJson('roomHermesSettings', {
    enabled: ['agent', 'full'].includes(preferences.usage),
    autoStart: preferences.usage === 'full',
    autoStop: true,
    fallbackEnabled: true,
    installMode: 'app-owned',
    command: 'hermes',
    args: 'gateway run --replace',
    apiBaseUrl: 'http://127.0.0.1:8642/v1',
    healthUrl: 'http://127.0.0.1:8642/health',
    agentModel: 'hermes-agent'
  });

  markDone();
  emit('go', '/');
}
</script>

<template>
  <main class="page onboarding-page">
    <section class="onboarding-shell">
      <header class="onboarding-head">
        <div>
          <p class="agent-console-kicker">Tsukuyomi Agent</p>
          <h1 class="section-title">{{ currentTitle }}</h1>
        </div>
        <button class="ghost-btn compact" type="button" @click="skip">跳过</button>
      </header>

      <div class="onboarding-progress" aria-label="配置进度">
        <span
          v-for="(item, index) in steps"
          :key="item"
          :class="{ active: index === step, done: index < step }"
        >{{ index + 1 }}</span>
      </div>

      <section v-if="step === 0" class="onboarding-panel">
        <h2>欢迎来到 Tsukuyomi Agent</h2>
        <p>先完成几项基础配置，然后就可以回到房间和八千代聊天、语音互动，或让她处理更复杂的任务。</p>
      </section>

      <section v-else-if="step === 1" class="onboarding-panel">
        <h2>你希望如何使用八千代？</h2>
        <div class="onboarding-choice-grid">
          <button class="onboarding-choice" :class="{ active: preferences.usage === 'chat' }" type="button" @click="preferences.usage = 'chat'">
            <strong>只聊天</strong><span>普通陪伴和轻量问答。</span>
          </button>
          <button class="onboarding-choice" :class="{ active: preferences.usage === 'voice' }" type="button" @click="preferences.usage = 'voice'">
            <strong>聊天 + 语音</strong><span>启用 TTS 语音体验。</span>
          </button>
          <button class="onboarding-choice" :class="{ active: preferences.usage === 'agent' }" type="button" @click="preferences.usage = 'agent'">
            <strong>聊天 + 深度任务</strong><span>需要时自动调用 Agent。</span>
          </button>
          <button class="onboarding-choice" :class="{ active: preferences.usage === 'full' }" type="button" @click="preferences.usage = 'full'">
            <strong>完整体验</strong><span>聊天、语音、记忆和深度任务。</span>
          </button>
        </div>
      </section>

      <section v-else-if="step === 2" class="onboarding-panel">
        <h2>配置对话模型</h2>
        <div class="button-row preset-row">
          <button v-for="(preset, name) in providerPresets" :key="name" class="chip" :class="{ active: preferences.llmProvider === name }" type="button" @click="applyProvider(name)">
            {{ preset.label }}
          </button>
        </div>
        <div class="form-grid">
          <label>API Key<input v-model="preferences.apiKey" type="password" placeholder="sk-..."></label>
          <label>API URL<input v-model="preferences.apiUrl" type="text" placeholder="https://api.example.com/v1/chat/completions"></label>
          <label>Model<input v-model="preferences.model" type="text" placeholder="deepseek-v4-flash"></label>
        </div>
      </section>

      <section v-else-if="step === 3" class="onboarding-panel">
        <h2>是否启用语音？</h2>
        <div class="onboarding-choice-grid">
          <button class="onboarding-choice" :class="{ active: preferences.ttsMode === 'none' }" type="button" @click="preferences.ttsMode = 'none'">
            <strong>暂不启用</strong><span>之后可在设置中开启。</span>
          </button>
          <button class="onboarding-choice" :class="{ active: preferences.ttsMode === 'provider' }" type="button" @click="preferences.ttsMode = 'provider'">
            <strong>在线 TTS</strong><span>默认使用 MiMo TTS 预设。</span>
          </button>
          <button class="onboarding-choice" :class="{ active: preferences.ttsMode === 'gpt-sovits' }" type="button" @click="preferences.ttsMode = 'gpt-sovits'">
            <strong>本地 GPT-SoVITS</strong><span>连接本机 9880 接口。</span>
          </button>
        </div>
      </section>

      <section v-else-if="step === 4" class="onboarding-panel">
        <h2>是否启用长期记忆？</h2>
        <div class="onboarding-choice-grid">
          <button class="onboarding-choice" :class="{ active: preferences.memoryMode === 'local' }" type="button" @click="preferences.memoryMode = 'local'">
            <strong>本地记忆</strong><span>保存在当前设备。</span>
          </button>
          <button class="onboarding-choice" :class="{ active: preferences.memoryMode === 'server' }" type="button" @click="preferences.memoryMode = 'server'">
            <strong>登录后服务端记忆</strong><span>未登录时自动回退本地。</span>
          </button>
          <button class="onboarding-choice" :class="{ active: preferences.memoryMode === 'off' }" type="button" @click="preferences.memoryMode = 'off'">
            <strong>不启用</strong><span>只保留当前对话。</span>
          </button>
        </div>
      </section>

      <section v-else class="onboarding-panel">
        <h2>配置完成</h2>
        <p>接下来会进入月读房间。之后你仍然可以在设置里修改模型、语音、记忆和高级 Agent 能力。</p>
      </section>

      <footer class="onboarding-actions">
        <button class="ghost-btn" type="button" :disabled="step === 0" @click="back">上一步</button>
        <button class="primary-btn" type="button" @click="next">{{ isLastStep ? '进入房间' : '下一步' }}</button>
      </footer>
    </section>
  </main>
</template>
