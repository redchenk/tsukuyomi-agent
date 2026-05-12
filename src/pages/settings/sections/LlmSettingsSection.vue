<script setup>
defineProps({
  llm: { type: Object, required: true },
  presets: { type: Object, required: true }
});

const emit = defineEmits(['apply-preset', 'save', 'test']);
</script>

<template>
  <article class="room-settings-card">
    <h2>LLM API</h2>
    <div class="button-row preset-row">
      <button v-for="(preset, name) in presets" :key="name" class="chip" type="button" @click="emit('apply-preset', name)">{{ preset.label }}</button>
    </div>
    <div class="form-grid">
      <label>API 端点<input v-model="llm.apiUrl" type="text" placeholder="https://api.openai.com/v1/chat/completions"></label>
      <label>API Key<input v-model="llm.apiKey" type="password" placeholder="sk-..."></label>
      <label>模型名称<input v-model="llm.model" type="text" placeholder="gpt-4o-mini"></label>
      <label>图片理解策略<select v-model="llm.visionMode">
        <option value="auto">自动识别视觉模型</option>
        <option value="llm">强制发送给 LLM</option>
        <option value="mcp">使用 MCP understand_image</option>
      </select></label>
      <label class="check-row"><input v-model="llm.useProxy" type="checkbox"> 使用服务器受限代理规避 CORS</label>
      <p class="field-hint">关闭时由浏览器直连供应商，更保护隐私；开启后请求会经过本站后端，仅允许预设供应商域名，用于处理 CORS 限制。</p>
      <div class="button-row">
        <button class="primary-btn" type="button" @click="emit('save')">保存 LLM</button>
        <button class="ghost-btn" type="button" @click="emit('test')">测试连接</button>
      </div>
    </div>
  </article>
</template>
