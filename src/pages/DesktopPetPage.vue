<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { emitTo } from '@tauri-apps/api/event';
import { useDesktopPet } from '../composables/desktop/useDesktopPet';
import { useLive2D } from '../composables/room/useLive2D';
import { useRoomChat } from '../composables/room/useRoomChat';
import { readJson } from '../services/room/roomStorage';

defineOptions({ name: 'DesktopPetPage' });

const emit = defineEmits(['go']);

const pet = useDesktopPet();
const live2d = useLive2D();
const chat = useRoomChat({ live2d });
const visibleReply = ref(null);
const latestPetReply = computed(() => {
  const visibleMessages = chat.messages.value
    .filter((message) => ['assistant', 'system'].includes(message.role))
    .filter((message) => String(message.content || '').trim() && message.content !== 'Live2D is ready');
  return visibleMessages[visibleMessages.length - 1] || null;
});
const ttsBusy = computed(() => ['loading', 'playing'].includes(chat.ttsState.value.status));
const ttsButtonLabel = computed(() => {
  if (chat.ttsState.value.status === 'loading') return '生成中';
  if (chat.ttsState.value.status === 'playing') return '播放中';
  return 'TTS';
});
let replyHideTimer = 0;

function isTtsEnabled() {
  return Boolean(readJson('roomTTSSettings', {}).enabled);
}

function clearReplyHideTimer() {
  if (replyHideTimer) {
    window.clearTimeout(replyHideTimer);
    replyHideTimer = 0;
  }
}

function replyVisibleMs(message) {
  const length = String(message?.content || '').trim().length;
  return Math.min(26000, Math.max(9000, length * 130));
}

function scheduleReplyHide(message = visibleReply.value) {
  clearReplyHideTimer();
  if (!message || message.pending) return;
  replyHideTimer = window.setTimeout(() => {
    if (visibleReply.value?.id === message.id) visibleReply.value = null;
  }, replyVisibleMs(message));
}

async function openPetMode() {
  await pet.enterWindowMode();
  await nextTick();
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await live2d.init();
}

async function ask() {
  const reply = await chat.send();
  if (reply && isTtsEnabled()) {
    await chat.playTTS(reply);
  }
}

async function playReplyTTS() {
  if (!visibleReply.value || visibleReply.value.role !== 'assistant' || visibleReply.value.pending || ttsBusy.value) return;
  clearReplyHideTimer();
  await chat.playTTS(visibleReply.value.content, visibleReply.value.id);
  scheduleReplyHide();
}

async function closePet() {
  if (pet.isPetWindow.value) {
    await emitTo('main', 'tsukuyomi:leave-pet-mode').catch(() => {});
    await pet.closePetWindow();
    return;
  }
  emit('go', '/');
}

onMounted(openPetMode);
watch(latestPetReply, (message) => {
  if (!message) {
    visibleReply.value = null;
    clearReplyHideTimer();
    return;
  }
  visibleReply.value = message;
  scheduleReplyHide(message);
});
onBeforeUnmount(clearReplyHideTimer);
</script>

<template>
  <main class="desktop-pet-page" aria-label="桌宠模式">
    <section
      id="desktopPetPanel"
      class="desktop-pet-panel"
      :style="pet.panelStyle.value"
    >
      <div class="desktop-pet-controls">
        <button
          class="desktop-pet-icon-btn"
          type="button"
          aria-label="关闭桌宠"
          title="关闭桌宠"
          @pointerdown.stop
          @click.stop="closePet"
        >x</button>
        <button
          class="desktop-pet-icon-btn"
          type="button"
          aria-label="重置位置"
          title="重置位置"
          @pointerdown.stop
          @click.stop="pet.resetPosition()"
        >↻</button>
      </div>

      <section
        class="desktop-pet-stage"
        aria-label="Live2D stage"
        @pointerdown="pet.startDrag($event, 'desktopPetPanel')"
      >
        <div id="live2d-container" class="desktop-pet-live2d"></div>
        <div v-if="live2d.loading.value" class="desktop-pet-stage-loading">LIVE2D LOADING...</div>
        <div v-else-if="live2d.error.value" class="desktop-pet-error">{{ live2d.error.value }}</div>
      </section>

      <aside
        v-if="visibleReply"
        class="desktop-pet-reply"
        :class="[`desktop-pet-reply-${visibleReply.role}`]"
        aria-live="polite"
        @pointerenter="clearReplyHideTimer"
        @pointerleave="scheduleReplyHide()"
        @pointerdown.stop
      >
        <div class="desktop-pet-reply-bar">
          <span>{{ visibleReply.pending ? '回应中' : (visibleReply.role === 'system' ? '提示' : '八千代') }}</span>
          <button
            v-if="visibleReply.role === 'assistant' && !visibleReply.pending"
            type="button"
            class="desktop-pet-tts-btn"
            :disabled="ttsBusy"
            @click.stop="playReplyTTS"
          >
            {{ ttsButtonLabel }}
          </button>
        </div>
        <p>{{ visibleReply.content }}</p>
      </aside>

      <form class="desktop-pet-input-row" @submit.prevent="ask">
        <input
          v-model="chat.input.value"
          type="text"
          placeholder="问八千代..."
          autocomplete="off"
          @pointerdown.stop
          @keydown.enter.prevent="ask"
        >
        <button type="submit" :disabled="chat.sending.value">发送</button>
      </form>
    </section>
  </main>
</template>

<style>
.desktop-pet-page {
  position: fixed;
  inset: 0;
  overflow: hidden;
  pointer-events: auto;
  background: transparent !important;
}

.desktop-pet-panel {
  position: relative;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  gap: 6px;
  pointer-events: auto;
  overflow: visible;
  padding: 0;
  border: 0 !important;
  border-radius: 0;
  color: rgba(255, 255, 255, 0.94);
  background: transparent !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  user-select: none;
}

.desktop-pet-panel::before {
  display: none !important;
}

.desktop-pet-controls {
  position: absolute;
  top: 6px;
  right: 8px;
  z-index: 4;
  display: flex;
  gap: 5px;
  opacity: 0.2;
  transition: opacity 0.16s ease;
}

.desktop-pet-panel:hover .desktop-pet-controls,
.desktop-pet-controls:focus-within {
  opacity: 1;
}

.desktop-pet-icon-btn {
  display: inline-grid;
  place-items: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 999px;
  color: rgba(255, 255, 255, 0.9);
  background: rgba(11, 15, 26, 0.38);
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.18);
  cursor: pointer;
}

.desktop-pet-stage {
  position: relative;
  width: 100%;
  min-height: 0;
  overflow: hidden;
  border-radius: 0;
  background: transparent !important;
  cursor: grab;
}

.desktop-pet-live2d {
  width: 100%;
  height: 100%;
  background: transparent !important;
}

.desktop-pet-live2d canvas {
  display: block;
  width: 100% !important;
  height: 100% !important;
  background: transparent !important;
  filter: drop-shadow(0 16px 24px rgba(0, 0, 0, 0.32));
  touch-action: none;
}

.desktop-pet-error {
  position: absolute;
  left: 0.75rem;
  right: 0.75rem;
  bottom: 0.7rem;
  padding: 0.45rem 0.6rem;
  border-radius: 12px;
  font-size: 0.78rem;
  color: #ffd5d5;
  background: rgba(130, 34, 54, 0.42);
  backdrop-filter: blur(10px);
}

.desktop-pet-stage-loading {
  position: absolute;
  left: 0.75rem;
  right: 0.75rem;
  bottom: 0.7rem;
  padding: 0.45rem 0.6rem;
  border-radius: 12px;
  font-size: 0.78rem;
  color: rgba(255, 255, 255, 0.86);
  background: rgba(26, 33, 51, 0.54);
  backdrop-filter: blur(10px);
}

.desktop-pet-reply {
  display: block;
  position: absolute;
  right: 8px;
  bottom: 50px;
  left: 8px;
  z-index: 3;
  max-height: 108px;
  padding: 9px 12px;
  overflow: auto;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 14px;
  color: rgba(255, 255, 255, 0.94);
  background: rgba(11, 15, 26, 0.42);
  box-shadow: 0 12px 26px rgba(0, 0, 0, 0.2);
  backdrop-filter: blur(14px) saturate(1.08);
  font-size: 13px;
  line-height: 1.55;
  white-space: pre-wrap;
  user-select: text;
}

.desktop-pet-reply-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 5px;
  color: rgba(255, 255, 255, 0.66);
  font-size: 11px;
  line-height: 1;
}

.desktop-pet-reply p {
  margin: 0;
}

.desktop-pet-tts-btn {
  display: inline-grid;
  place-items: center;
  min-width: 46px;
  height: 24px;
  padding: 0 8px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 999px;
  color: rgba(255, 255, 255, 0.9);
  background: rgba(255, 255, 255, 0.08);
  cursor: pointer;
}

.desktop-pet-tts-btn:disabled {
  cursor: progress;
  opacity: 0.68;
}

.desktop-pet-reply-system {
  color: #ffd5d5;
  background: rgba(130, 34, 54, 0.42);
}

.desktop-pet-input-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 58px;
  gap: 6px;
  align-items: center;
  padding: 0 6px 6px;
  pointer-events: auto;
}

.desktop-pet-input-row input {
  min-width: 0;
  height: 36px;
  padding: 0 12px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 999px;
  color: rgba(255, 255, 255, 0.94);
  background: rgba(11, 15, 26, 0.38);
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.18);
  outline: none;
  backdrop-filter: blur(12px) saturate(1.08);
}

.desktop-pet-input-row button {
  display: inline-grid;
  place-items: center;
  height: 36px;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 999px;
  color: rgba(255, 255, 255, 0.92);
  background: rgba(11, 15, 26, 0.42);
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.18);
  cursor: pointer;
  backdrop-filter: blur(12px) saturate(1.08);
}

.desktop-pet-input-row button:disabled {
  cursor: progress;
  opacity: 0.68;
}

</style>
