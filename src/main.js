import { createApp } from 'vue';
import App from './App.vue';
import { router } from './router';
import './styles/global.css';

const publicStyles = [
  'assets/css/vue/vue/foundation.css',
  'assets/css/vue/vue/shell.css',
  'assets/css/vue/vue/forms.css',
  'assets/css/vue/vue/controls.css',
  'assets/css/vue/vue/pages/room.css',
  'assets/css/vue/vue/pages/room-settings.css',
  'assets/css/vue/vue/pages/agent-console.css',
  'assets/css/vue/vue/responsive.css',
  'assets/css/vue/vue/modern-theme.css',
  'assets/css/vue/vue/mobile-polish.css'
];

function appAsset(path) {
  return `${import.meta.env.BASE_URL || '/'}${path.replace(/^\/+/, '')}`;
}

publicStyles.forEach((href) => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = appAsset(href);
  document.head.appendChild(link);
});

const app = createApp(App);

app.config.errorHandler = (err, vm, info) => {
  console.error('Tsukuyomi app error:', err, info);
};

app.use(router);
app.mount('#app');
