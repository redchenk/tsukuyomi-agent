import { createRouter, createWebHashHistory } from 'vue-router';
import AgentConsolePage from './pages/AgentConsolePage.vue';
import DesktopPetPage from './pages/DesktopPetPage.vue';
import RoomPage from './pages/RoomPage.vue';
import RoomSettingsPage from './pages/RoomSettingsPage.vue';

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'room', component: RoomPage },
    { path: '/room', redirect: '/' },
    { path: '/agent', name: 'agent', component: AgentConsolePage },
    { path: '/pet', name: 'pet', component: DesktopPetPage },
    { path: '/settings', name: 'settings', component: RoomSettingsPage },
    { path: '/room/settings', redirect: '/settings' },
    { path: '/:pathMatch(.*)*', redirect: '/' }
  ]
});
