<script setup>
defineProps({
  memory: { type: Object, required: true },
  memoryLocationText: { type: String, required: true },
  memoryCount: { type: Number, required: true }
});

const emit = defineEmits(['save', 'refresh', 'clear']);
</script>

<template>
  <article class="room-settings-card">
    <h2>长期记忆</h2>
    <div class="form-grid">
      <label class="check-row"><input v-model="memory.enabled" type="checkbox"> 启用长期记忆</label>
      <p class="field-hint">{{ memoryLocationText }} 当前身份已有 {{ memoryCount }} 条记忆。</p>
      <div class="button-row">
        <button class="primary-btn" type="button" @click="emit('save')">保存记忆设置</button>
        <button class="ghost-btn" type="button" @click="emit('refresh')">刷新记忆</button>
        <button class="danger-btn" type="button" @click="emit('clear')">清空本用户记忆</button>
      </div>
    </div>
  </article>
</template>
