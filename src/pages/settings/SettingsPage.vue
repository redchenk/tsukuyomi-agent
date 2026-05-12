<script setup>
import RoomSettingsPage from '../RoomSettingsPage.vue';

const props = defineProps({
  user: { type: Object, default: null }
});

const emit = defineEmits(['go']);
</script>

<template>
  <RoomSettingsPage :user="props.user" @go="emit('go', $event)" />
</template>
