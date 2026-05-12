import { computed, onActivated, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useLive2D } from './useLive2D';
import { useRoomChat } from './useRoomChat';
import { useRoomNote } from './useRoomNote';
import { useRoomPanels } from './useRoomPanels';
import { useRoomProfile } from './useRoomProfile';
import { useRoomWorld } from './useRoomWorld';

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

  async function init() {
    if (suspendedForPetMode.value) return;
    const requestId = ++initRequestId;
    if (live2d.loading.value || live2d.ready.value) {
      loading.active = false;
      loading.detail = 'Room assets are already ready.';
      return;
    }
    loading.active = true;
    loading.title = 'SYNCHRONIZING...';
    loading.detail = 'Loading room assets...';
    world.initRoomWorld();
    try {
      await live2d.init();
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
    await init();
    chat.reloadHistory?.();
  }

  function onPetModeLeave() {
    resumeAfterPetMode().catch(() => {});
  }

  function destroy() {
    world.destroyRoomWorld();
    chat.destroy();
    live2d.destroy();
  }

  onMounted(init);
  onMounted(() => {
    window.addEventListener(petModeEventName, onPetModeEnter);
    window.addEventListener(petModeLeaveEventName, onPetModeLeave);
  });
  onActivated(async () => {
    if (suspendedForPetMode.value) return;
    if (live2d.ready.value) {
      loading.active = false;
      live2d.applyModelSettings();
    } else if (!live2d.loading.value) {
      await init();
    }
    chat.reloadHistory?.();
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
