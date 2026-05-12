<script setup>
defineProps({
  memory: { type: Object, required: true },
  memoryList: { type: Array, required: true },
  memoryLoading: { type: Boolean, required: true },
  memoryModeLabel: { type: String, required: true },
  memoryCount: { type: Number, required: true },
  memoryTypeOptions: { type: Array, required: true },
  memoryTypeLabel: { type: Function, required: true }
});

const emit = defineEmits([
  'toggle',
  'load',
  'save-edit',
  'cancel-edit',
  'toggle-content',
  'edit',
  'delete'
]);
</script>

<template>
  <article class="room-settings-card room-memory-manager" :class="{ collapsed: !memory.managerOpen }">
    <button
      class="memory-manager-toggle"
      type="button"
      :aria-expanded="memory.managerOpen"
      @click="emit('toggle')"
    >
      <span>
        <strong>记忆管理</strong>
        <small>{{ memoryModeLabel }}已有 {{ memoryCount }} 条，展开后可搜索、编辑和删除。</small>
      </span>
      <span class="memory-manager-icon">{{ memory.managerOpen ? '收起' : '展开' }}</span>
    </button>
    <div v-if="memory.managerOpen" class="memory-manager-body">
      <div class="memory-toolbar">
        <input v-model="memory.query" type="text" placeholder="搜索记忆内容、偏好或项目">
        <select v-model="memory.type">
          <option v-for="item in memoryTypeOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
        <button class="ghost-btn" type="button" @click="emit('load')">{{ memoryLoading ? '读取中...' : '检索' }}</button>
      </div>
      <form v-if="memory.editing" class="memory-editor" @submit.prevent="emit('save-edit')">
        <label>类型
          <select v-model="memory.editing.type">
            <option v-for="item in memoryTypeOptions.filter((option) => option.value)" :key="item.value" :value="item.value">{{ item.label }}</option>
          </select>
        </label>
        <label>摘要<input v-model="memory.editing.summary" type="text"></label>
        <label>内容<textarea v-model="memory.editing.content"></textarea></label>
        <label>标签<input v-model="memory.editing.tags" type="text" placeholder="逗号分隔"></label>
        <div class="memory-score-row">
          <label>重要度 <strong>{{ Number(memory.editing.importance).toFixed(2) }}</strong><input v-model="memory.editing.importance" type="range" min="0" max="1" step="0.05"></label>
          <label>置信度 <strong>{{ Number(memory.editing.confidence).toFixed(2) }}</strong><input v-model="memory.editing.confidence" type="range" min="0" max="1" step="0.05"></label>
        </div>
        <div class="button-row">
          <button class="primary-btn" type="submit">保存记忆</button>
          <button class="ghost-btn" type="button" @click="emit('cancel-edit')">取消</button>
        </div>
      </form>
      <div v-if="!memoryList.length" class="field-hint">{{ memoryLoading ? '正在读取记忆...' : `还没有可显示的${memoryModeLabel}。` }}</div>
      <div v-else class="memory-list">
        <article v-for="item in memoryList" :key="item.id" class="memory-item">
          <div class="memory-item-head">
            <span class="chip">{{ memoryTypeLabel(item.type) }}</span>
            <span class="field-hint">重要度 {{ Number(item.importance || 0).toFixed(2) }} · 置信度 {{ Number(item.confidence || 0).toFixed(2) }}</span>
          </div>
          <strong>{{ item.summary }}</strong>
          <button class="memory-expand-btn" type="button" @click="emit('toggle-content', item)">
            {{ memory.expanded[item.id] ? '收起原文' : '展开原文' }}
          </button>
          <p v-if="memory.expanded[item.id]">{{ item.content || '正在读取原文...' }}</p>
          <div v-if="item.tags?.length" class="memory-tags">
            <span v-for="tag in item.tags" :key="`${item.id}-${tag}`">{{ tag }}</span>
          </div>
          <div class="button-row">
            <button class="ghost-btn" type="button" @click="emit('edit', item)">编辑</button>
            <button class="danger-btn" type="button" @click="emit('delete', item)">删除</button>
          </div>
        </article>
      </div>
    </div>
  </article>
</template>
