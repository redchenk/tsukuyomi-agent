<script setup>
import AgentConsolePage from '../AgentConsolePage.vue';
import AgentSettingsSection from './sections/AgentSettingsSection.vue';
import McpSettingsSection from './sections/McpSettingsSection.vue';
import { useRoomSettings } from '../../composables/settings/useRoomSettings';

const props = defineProps({
  user: { type: Object, default: null }
});
const emit = defineEmits(['go']);

const {
  toast,
  testDialog,
  mcp,
  hermes,
  soul,
  DATA_ACCESS_WHITELIST,
  COMPUTER_CONTROL_WHITELIST,
  hermesStatusLabel,
  hermesStatusHint,
  loadSettings,
  testDialogTargetLabel,
  testStatusLabel,
  closeTestDialog,
  applyMcpProvider,
  saveMCP,
  testMCPWithDialog,
  saveHermes,
  saveSoul,
  refreshHermes,
  syncHermes,
  stopHermes,
  cleanupHermes,
  updateHermes
} = useRoomSettings(props);
</script>

<template>
  <main class="page room-settings-page advanced-settings-page">
    <section class="room-settings-hero">
      <div>
        <div class="hub-kicker">Advanced Settings</div>
        <h1 class="section-title">高级设置</h1>
        <p class="section-subtitle">这里集中管理 Hermes Agent、MCP 工具和运行时调试。日常聊天仍从房间开始。</p>
      </div>
      <div class="room-settings-actions">
        <button class="primary-btn" type="button" @click="emit('go', '/settings')">返回普通设置</button>
        <button class="ghost-btn" type="button" @click="emit('go', '/tasks')">任务中心</button>
        <button class="ghost-btn" type="button" @click="loadSettings">重新读取</button>
      </div>
    </section>

    <section class="room-advanced-settings-grid advanced-settings-grid">
      <AgentSettingsSection
        :hermes="hermes"
        :soul="soul"
        :data-access-whitelist="DATA_ACCESS_WHITELIST"
        :computer-control-whitelist="COMPUTER_CONTROL_WHITELIST"
        :status-label="hermesStatusLabel"
        :status-hint="hermesStatusHint"
        @save="saveHermes"
        @save-soul="saveSoul"
        @sync="syncHermes"
        @update="updateHermes"
        @refresh="refreshHermes"
        @stop="stopHermes"
        @cleanup="cleanupHermes"
      />
      <McpSettingsSection
        :mcp="mcp"
        @apply-provider="applyMcpProvider"
        @save="saveMCP"
        @test="testMCPWithDialog"
      />
    </section>

    <AgentConsolePage embedded @go="emit('go', $event)" />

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
