<script setup>
defineProps({
  tts: { type: Object, required: true },
  presets: { type: Object, required: true },
  languageOptions: { type: Array, required: true },
  gptSovitsPathWarning: { type: Function, required: true },
  defaultTtsUrl: { type: Function, required: true }
});

const emit = defineEmits(['apply-preset', 'save', 'test']);
</script>

<template>
  <article class="room-settings-card">
    <h2>TTS 语音</h2>
    <div class="button-row preset-row">
      <button v-for="(preset, name) in presets" :key="name" class="chip" type="button" @click="emit('apply-preset', name)">{{ preset.label }}</button>
    </div>
    <div class="form-grid">
      <label class="check-row"><input v-model="tts.enabled" type="checkbox"> 启用语音合成</label>
      <label>Provider<select v-model="tts.provider">
        <option value="mimo">MiMo-V2.5-TTS</option>
        <option value="openai">OpenAI TTS</option>
        <option value="openai-compatible">OpenAI Compatible</option>
        <option value="minimax">MiniMax TTS</option>
        <option value="elevenlabs">ElevenLabs</option>
        <option value="gpt-sovits">本地 GPT-SoVITS</option>
        <option value="custom">自定义 OpenAI 兼容</option>
      </select></label>
      <label>API 端点<input v-model="tts.apiUrl" type="text" placeholder="https://api.openai.com/v1/audio/speech"></label>
      <label>API Key<input v-model="tts.apiKey" type="password" placeholder="sk-..."></label>
      <label>模型名称<input v-model="tts.model" type="text" placeholder="tts-1 / speech-02-hd / eleven_multilingual_v2"></label>
      <label>音色 / Voice ID<input v-model="tts.voice" type="text" placeholder="alloy / female-shaonv / ElevenLabs voice id"></label>
      <template v-if="tts.provider === 'gpt-sovits'">
        <label>文本语言<select v-model="tts.textLang">
          <option v-for="option in languageOptions" :key="`text-${option.value}`" :value="option.value">{{ option.label }}</option>
        </select></label>
        <label>参考音频路径<input v-model="tts.refAudioPath" type="text" placeholder="E:\\visualstudio\\tts\\xxx.wav"></label>
        <label>参考音频文本<input v-model="tts.promptText" type="text" placeholder="参考音频里说的话"></label>
        <label>参考音频语言<select v-model="tts.promptLang">
          <option v-for="option in languageOptions" :key="`prompt-${option.value}`" :value="option.value">{{ option.label }}</option>
        </select></label>
        <label>GPT 权重路径<input v-model="tts.gptWeightPath" type="text" placeholder="GPT_weights_v2ProPlus/yachiyo-v2pro-e15.ckpt"></label>
        <label>SoVITS 权重路径<input v-model="tts.sovitsWeightPath" type="text" placeholder="SoVITS_weights_v2ProPlus/yachiyo-v2pro_e8_s456.pth"></label>
        <p v-if="gptSovitsPathWarning(tts.refAudioPath)" class="field-hint warning-text">{{ gptSovitsPathWarning(tts.refAudioPath) }}</p>
      </template>
      <label v-if="tts.provider !== 'gpt-sovits'" class="check-row"><input v-model="tts.useProxy" type="checkbox"> 使用服务器受限代理规避 CORS</label>
      <p class="field-hint" v-if="tts.provider === 'gpt-sovits'">本机 GPT-SoVITS 仅支持浏览器直连 {{ defaultTtsUrl('gpt-sovits') }}。请在当前设备上启动 GPT-SoVITS API。</p>
      <p class="field-hint" v-else>LLM 预设均按 OpenAI-compatible Chat Completions 格式请求。TTS 中 OpenAI Compatible/自定义按 OpenAI Audio Speech 格式请求；ElevenLabs 使用 voice id；MiniMax 使用 t2a_v2 JSON 返回音频。</p>
      <div class="button-row">
        <button class="primary-btn" type="button" @click="emit('save')">保存 TTS</button>
        <button class="ghost-btn" type="button" @click="emit('test')">测试语音</button>
      </div>
    </div>
  </article>
</template>
