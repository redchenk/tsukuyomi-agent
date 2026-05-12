<script setup>
import KnowledgeSettingsSection from './settings/sections/KnowledgeSettingsSection.vue';
import LlmSettingsSection from './settings/sections/LlmSettingsSection.vue';
import MemoryManagerSection from './settings/sections/MemoryManagerSection.vue';
import MemorySummarySection from './settings/sections/MemorySummarySection.vue';
import ModelSettingsSection from './settings/sections/ModelSettingsSection.vue';
import TtsSettingsSection from './settings/sections/TtsSettingsSection.vue';
import { useRoomSettings } from '../composables/settings/useRoomSettings';

const props = defineProps({
  user: { type: Object, default: null }
});

const emit = defineEmits(['go']);

const {
  LLM_PRESETS,
  TTS_PRESETS,
  GPT_SOVITS_LANGUAGE_OPTIONS,
  toast,
  testDialog,
  memoryCount,
  memoryList,
  memoryLoading,
  model,
  llm,
  tts,
  memory,
  knowledge,
  memoryModeLabel,
  memoryLocationText,
  memoryTypeOptions,
  loadSettings,
  defaultTtsUrl,
  gptSovitsPathWarning,
  testDialogTargetLabel,
  testStatusLabel,
  closeTestDialog,
  saveModel,
  resetModel,
  resetPanels,
  applyPreset,
  applyTtsPreset,
  saveLLM,
  testLLM,
  saveTTS,
  testTTS,
  saveMemory,
  loadVisibleMemories,
  clearMemory,
  saveKnowledge,
  toggleKnowledgeManager,
  resetKnowledgeDraft,
  editKnowledgeEntry,
  saveKnowledgeEntry,
  deleteKnowledgeEntry,
  resetKnowledgeDefaults,
  toggleMemoryManager,
  saveMemoryEdit,
  cancelMemoryEdit,
  toggleMemoryContent,
  editMemory,
  deleteMemoryItem,
  memoryTypeLabel
} = useRoomSettings(props);
</script>

<template>
  <main class="page room-settings-page">
    <section class="room-settings-hero">
      <div>
        <div class="hub-kicker">Room Settings</div>
        <h1 class="section-title">房间设置</h1>
        <p class="section-subtitle">这里保留日常会用到的模型位置、对话模型、语音和记忆设置。Agent、MCP 与运行时调试已移到高级设置。</p>
      </div>
      <div class="room-settings-actions">
        <a class="primary-btn" href="#/" @click.prevent="emit('go', '/room')">返回房间</a>
        <button class="ghost-btn" type="button" @click="emit('go', '/settings/advanced')">高级设置</button>
        <button class="ghost-btn" type="button" @click="loadSettings">重新读取</button>
      </div>
    </section>

    <section class="room-settings-grid">
      <ModelSettingsSection
        :model="model"
        @save="saveModel"
        @reset-model="resetModel"
        @reset-panels="resetPanels"
      />

      <LlmSettingsSection
        :llm="llm"
        :presets="LLM_PRESETS"
        @apply-preset="applyPreset"
        @save="saveLLM"
        @test="testLLM"
      />

      <TtsSettingsSection
        :tts="tts"
        :presets="TTS_PRESETS"
        :language-options="GPT_SOVITS_LANGUAGE_OPTIONS"
        :gpt-sovits-path-warning="gptSovitsPathWarning"
        :default-tts-url="defaultTtsUrl"
        @apply-preset="applyTtsPreset"
        @save="saveTTS"
        @test="testTTS"
      />

      <MemorySummarySection
        :memory="memory"
        :memory-location-text="memoryLocationText"
        :memory-count="memoryCount"
        @save="saveMemory"
        @refresh="loadVisibleMemories"
        @clear="clearMemory"
      />

      <KnowledgeSettingsSection
        :knowledge="knowledge"
        @toggle="toggleKnowledgeManager"
        @save-entry="saveKnowledgeEntry"
        @reset-draft="resetKnowledgeDraft"
        @save="saveKnowledge"
        @reset-defaults="resetKnowledgeDefaults"
        @edit-entry="editKnowledgeEntry"
        @delete-entry="deleteKnowledgeEntry"
      />

      <MemoryManagerSection
        :memory="memory"
        :memory-list="memoryList"
        :memory-loading="memoryLoading"
        :memory-mode-label="memoryModeLabel"
        :memory-count="memoryCount"
        :memory-type-options="memoryTypeOptions"
        :memory-type-label="memoryTypeLabel"
        @toggle="toggleMemoryManager"
        @load="loadVisibleMemories"
        @save-edit="saveMemoryEdit"
        @cancel-edit="cancelMemoryEdit"
        @toggle-content="toggleMemoryContent"
        @edit="editMemory"
        @delete="deleteMemoryItem"
      />

      <section class="room-advanced-settings-group" aria-label="高级能力设置">
        <div class="room-advanced-settings-head room-advanced-entry-card">
          <div>
            <h2>高级能力</h2>
            <p class="field-hint">Hermes Agent、MCP 工具、Runtime 路径、事件日志和配置快照都集中在高级设置里，普通聊天不需要理解这些技术项。</p>
          </div>
          <button class="primary-btn compact" type="button" @click="emit('go', '/settings/advanced')">打开高级设置</button>
        </div>
      </section>
    </section>

    <Teleport to="body">
      <div
        v-if="testDialog.visible"
        class="room-test-modal"
        role="dialog"
        aria-modal="true"
        :aria-label="testDialog.title || testDialogTargetLabel()"
        @click.self="closeTestDialog"
      >
        <section class="room-test-modal-card">
          <div class="room-test-dialog-head">
            <span class="room-test-status" :class="testDialog.status">{{ testStatusLabel(testDialog.status) }}</span>
            <button class="ghost-btn compact" type="button" @click="closeTestDialog">关闭</button>
          </div>
          <small class="room-test-target">{{ testDialogTargetLabel() }}</small>
          <h3>{{ testDialog.title }}</h3>
          <p>{{ testDialog.message }}</p>
          <pre v-if="testDialog.detail">{{ testDialog.detail }}</pre>
        </section>
      </div>
    </Teleport>

    <div v-if="toast.visible" class="plaza-toast show">{{ toast.text }}</div>
  </main>
</template>
