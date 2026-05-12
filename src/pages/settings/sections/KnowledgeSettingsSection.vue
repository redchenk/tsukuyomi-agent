<script setup>
defineProps({
  knowledge: { type: Object, required: true }
});

const emit = defineEmits([
  'toggle',
  'save-entry',
  'reset-draft',
  'save',
  'reset-defaults',
  'edit-entry',
  'delete-entry'
]);
</script>

<template>
  <article class="room-settings-card room-knowledge-manager" :class="{ collapsed: !knowledge.managerOpen }">
    <button
      class="memory-manager-toggle"
      type="button"
      :aria-expanded="knowledge.managerOpen"
      @click="emit('toggle')"
    >
      <span>
        <strong>角色知识库</strong>
        <small>用于还原八千代的人格、说话方式和关系设定。当前有 {{ knowledge.entries.length }} 条知识。</small>
      </span>
      <span class="memory-manager-icon">{{ knowledge.managerOpen ? '收起' : '展开' }}</span>
    </button>
    <div v-if="knowledge.managerOpen" class="memory-manager-body">
      <label class="check-row"><input v-model="knowledge.enabled" type="checkbox"> 启用角色知识库注入</label>
      <p class="field-hint">知识库保存在当前浏览器 localStorage。聊天时会按用户问题选取相关条目注入 LLM，不会覆盖每个用户独立的长期记忆。</p>
      <form class="knowledge-editor" @submit.prevent="emit('save-entry')">
        <label>标题<input v-model="knowledge.draft.title" type="text" placeholder="例如：月见八千代的说话方式"></label>
        <label>内容<textarea v-model="knowledge.draft.content" placeholder="写入角色事实、人设规则、口吻或行为边界"></textarea></label>
        <label>标签<input v-model="knowledge.draft.tags" type="text" placeholder="逗号分隔，如 温柔, 月读, 创作者"></label>
        <label class="check-row"><input v-model="knowledge.draft.enabled" type="checkbox"> 启用这条知识</label>
        <div class="button-row">
          <button class="primary-btn" type="submit">{{ knowledge.editingId ? '保存条目' : '添加条目' }}</button>
          <button class="ghost-btn" type="button" @click="emit('reset-draft')">清空表单</button>
          <button class="ghost-btn" type="button" @click="emit('save')">保存知识库</button>
          <button class="danger-btn" type="button" @click="emit('reset-defaults')">恢复默认</button>
        </div>
      </form>
      <div class="knowledge-list">
        <article v-for="item in knowledge.entries" :key="item.id" class="memory-item knowledge-item" :class="{ disabled: !item.enabled }">
          <div class="memory-item-head">
            <span class="chip">{{ item.enabled ? '启用' : '停用' }}</span>
            <span class="field-hint">{{ item.tags || '未设置标签' }}</span>
          </div>
          <strong>{{ item.title }}</strong>
          <p>{{ item.content }}</p>
          <div class="button-row">
            <button class="ghost-btn" type="button" @click="emit('edit-entry', item)">编辑</button>
            <button class="danger-btn" type="button" @click="emit('delete-entry', item)">删除</button>
          </div>
        </article>
      </div>
    </div>
  </article>
</template>
