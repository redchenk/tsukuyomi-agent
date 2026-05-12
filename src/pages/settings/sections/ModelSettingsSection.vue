<script setup>
defineProps({
  model: { type: Object, required: true }
});

const emit = defineEmits(['save', 'reset-model', 'reset-panels']);
</script>

<template>
  <article class="room-settings-card">
    <h2>模型与浮窗</h2>
    <div class="form-grid">
      <label>模型大小 <strong>{{ model.scale }}%</strong><input v-model="model.scale" type="range" min="60" max="160"></label>
      <label>水平位置 <strong>{{ model.xOffset }}</strong><input v-model="model.xOffset" type="range" min="-240" max="240"></label>
      <label>垂直位置 <strong>{{ model.yOffset }}</strong><input v-model="model.yOffset" type="range" min="-180" max="180"></label>
      <div class="button-row">
        <button class="primary-btn" type="button" @click="emit('save')">保存模型设置</button>
        <button class="ghost-btn" type="button" @click="emit('reset-model')">重置模型</button>
        <button class="ghost-btn" type="button" @click="emit('reset-panels')">重置浮窗位置</button>
      </div>
    </div>
  </article>
</template>
