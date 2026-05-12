<script setup>
defineProps({
  hermes: { type: Object, required: true },
  statusLabel: { type: String, required: true },
  statusHint: { type: String, required: true }
});

const emit = defineEmits(['save', 'sync', 'refresh', 'stop', 'cleanup']);
</script>

<template>
  <article class="room-settings-card room-hermes-card">
    <h2>智能体后台</h2>
    <div class="hermes-status-row">
      <span class="chip" :class="{ active: hermes.status === 'running' }">{{ statusLabel }}</span>
      <span class="field-hint">{{ statusHint }}</span>
    </div>
    <div class="form-grid hermes-simple-grid">
      <label class="check-row"><input v-model="hermes.enabled" type="checkbox"> 启用智能体后台</label>
      <label class="check-row"><input v-model="hermes.autoStart" type="checkbox"> 打开应用时自动准备</label>
      <label class="check-row"><input v-model="hermes.autoStop" type="checkbox"> 关闭应用时自动停止</label>
      <label class="check-row"><input v-model="hermes.fallbackEnabled" type="checkbox"> 后台不可用时继续普通聊天</label>
      <p class="field-hint">保存 LLM、TTS 或记忆设置后会自动同步给 Hermes。语音仍使用当前 TTS 设置，本地 GPT-SoVITS 也保留。</p>
      <div class="button-row">
        <button class="ghost-btn" type="button" @click="emit('save')">保存</button>
        <button class="primary-btn" type="button" @click="emit('sync')">立即准备</button>
        <button class="ghost-btn" type="button" @click="emit('refresh')">刷新状态</button>
        <button class="ghost-btn" type="button" @click="emit('stop')">停止</button>
        <button class="danger-btn" type="button" @click="emit('cleanup')">重置后台</button>
      </div>
    </div>
  </article>
</template>
