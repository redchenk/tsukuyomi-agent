import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, reactive, ref } from 'vue';
import { useLive2D } from './useLive2D';
import { useRoomChat } from './useRoomChat';
import { useRoomNote } from './useRoomNote';
import { useRoomPanels } from './useRoomPanels';
import { useRoomProfile } from './useRoomProfile';
import { useRoomWorld } from './useRoomWorld';
import { createYachiyoSoul } from '../../services/room/yachiyoSoul';

export function useRoomState() {
  const loading = reactive({
    active: true,
    title: 'SYNCHRONIZING...',
    detail: 'Loading room assets...'
  });
  const live2d = useLive2D();
  const panels = useRoomPanels();
  const world = useRoomWorld();
  const profile = useRoomProfile();
  const note = useRoomNote();
  const chat = useRoomChat({ live2d });
  const petModeEventName = 'tsukuyomi:enter-pet-mode';
  const petModeLeaveEventName = 'tsukuyomi:leave-pet-mode';
  const suspendedForPetMode = ref(false);
  let initRequestId = 0;
  let needsActivationCheck = false;
  let soul = null;

  function waitForRoomRenderFrame() {
    if (typeof window === 'undefined') return Promise.resolve();
    return new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        window.setTimeout(resolve, 80);
      }));
    });
  }

  async function init(options = {}) {
    if (suspendedForPetMode.value) return;
    const requestId = ++initRequestId;
    const force = Boolean(options.force);
    const mounted = live2d.isMounted();
    if (!force && live2d.ready.value && mounted) {
      loading.active = false;
      loading.detail = 'Room assets are already ready.';
      return;
    }
    if (!force && live2d.loading.value) {
      loading.active = true;
      loading.detail = 'Room assets are still loading...';
      return;
    }
    loading.active = true;
    loading.title = 'SYNCHRONIZING...';
    loading.detail = force || (live2d.ready.value && !mounted) ? 'Restoring room assets...' : 'Loading room assets...';
    world.initRoomWorld();
    try {
      const shouldForceLive2D = force || (live2d.ready.value && !mounted);
      if (shouldForceLive2D) live2d.destroy();
      await waitForRoomRenderFrame();
      const ready = await live2d.init({ force: shouldForceLive2D });
      if (!ready) throw new Error(live2d.error.value || 'Live2D init failed');
      if (requestId !== initRequestId || suspendedForPetMode.value) {
        live2d.destroy();
        return;
      }
      loading.active = false;
    } catch (err) {
      if (requestId !== initRequestId || suspendedForPetMode.value) return;
      loading.title = 'LIVE2D LOAD FAILED';
      loading.detail = err?.message || 'Live2D init failed';
      loading.active = false;
    }
  }

  function suspendForPetMode() {
    suspendedForPetMode.value = true;
    initRequestId += 1;
    chat.stopTTS();
    live2d.destroy();
    world.destroyRoomWorld();
    loading.active = false;
  }

  function onPetModeEnter() {
    suspendForPetMode();
  }

  async function resumeAfterPetMode() {
    if (!suspendedForPetMode.value) return;
    suspendedForPetMode.value = false;
    loading.active = true;
    loading.title = 'SYNCHRONIZING...';
    loading.detail = 'Restoring room assets...';
    live2d.destroy();
    await waitForRoomRenderFrame();
    await init({ force: true });
    chat.reloadHistory?.();
  }

  function onPetModeLeave() {
    resumeAfterPetMode().catch(() => {});
  }

  function openChatForPendingDraft() {
    if (chat.consumePendingDraft?.()) {
      panels.openPanel('chatPanel');
    }
  }

  function destroy() {
    soul?.destroy?.();
    soul = null;
    world.destroyRoomWorld();
    chat.destroy();
    live2d.destroy();
  }

  onMounted(init);
  onMounted(() => {
    window.addEventListener(petModeEventName, onPetModeEnter);
    window.addEventListener(petModeLeaveEventName, onPetModeLeave);
    soul = createYachiyoSoul({ chat, panels });
    soul.start();
    openChatForPendingDraft();
  });
  onActivated(async () => {
    if (suspendedForPetMode.value) return;
    await waitForRoomRenderFrame();
    if (live2d.ready.value && live2d.isMounted()) {
      loading.active = false;
      live2d.applyModelSettings();
    } else if (needsActivationCheck || !live2d.loading.value) {
      await init({ force: needsActivationCheck || live2d.ready.value });
    }
    needsActivationCheck = false;
    chat.reloadHistory?.();
    openChatForPendingDraft();
  });
  onDeactivated(() => {
    needsActivationCheck = true;
  });
  onBeforeUnmount(destroy);
  onBeforeUnmount(() => {
    window.removeEventListener(petModeEventName, onPetModeEnter);
    window.removeEventListener(petModeLeaveEventName, onPetModeLeave);
  });

  return {
    loading,
    live2d,
    panels,
    world,
    profile,
    note,
    chat,
    suspendForPetMode,
    resumeAfterPetMode,
    roomStyle: computed(() => (world.world.value.temperature == null ? null : { '--room-temperature': world.world.value.temperature }))
  };
}
