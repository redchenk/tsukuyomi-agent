import { createRouter, createWebHashHistory } from 'vue-router';
import DesktopPetPage from './pages/DesktopPetPage.vue';
import MemoryCenterPage from './pages/MemoryCenterPage.vue';
import OnboardingPage from './pages/onboarding/OnboardingPage.vue';
import RoomPage from './pages/RoomPage.vue';
import TaskCenterPage from './pages/TaskCenterPage.vue';
import AdvancedSettingsPage from './pages/settings/AdvancedSettingsPage.vue';
import SettingsPage from './pages/settings/SettingsPage.vue';

const ONBOARDING_KEY = 'tsukuyomi_onboarding_done';
const LEGACY_SETUP_KEYS = [
  'roomLLMSettings',
  'roomTTSSettings',
  'roomHermesSettings',
  'roomMemorySettings'
];

function onboardingDone() {
  if (typeof localStorage === 'undefined') return true;
  if (localStorage.getItem(ONBOARDING_KEY) === 'true') return true;
  if (LEGACY_SETUP_KEYS.some((key) => localStorage.getItem(key))) {
    localStorage.setItem(ONBOARDING_KEY, 'true');
    return true;
  }
  return false;
}

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/onboarding', name: 'onboarding', component: OnboardingPage },
    { path: '/', name: 'room', component: RoomPage },
    { path: '/room', redirect: '/' },
    { path: '/tasks', name: 'tasks', component: TaskCenterPage },
    { path: '/memory', name: 'memory', component: MemoryCenterPage },
    { path: '/agent', redirect: '/tasks' },
    { path: '/pet', name: 'pet', component: DesktopPetPage },
    { path: '/settings', name: 'settings', component: SettingsPage },
    { path: '/settings/advanced', name: 'advanced-settings', component: AdvancedSettingsPage },
    { path: '/room/settings', redirect: '/settings' },
    { path: '/:pathMatch(.*)*', redirect: '/' }
  ]
});

router.beforeEach((to) => {
  if (!onboardingDone() && !['onboarding', 'pet'].includes(String(to.name || ''))) {
    return { name: 'onboarding' };
  }
  return true;
});
