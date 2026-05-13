<script setup>
defineProps({
  hermes: { type: Object, required: true },
  soul: { type: Object, required: true },
  dataAccessWhitelist: { type: Array, default: () => [] },
  computerControlWhitelist: { type: Array, default: () => [] },
  statusLabel: { type: String, required: true },
  statusHint: { type: String, required: true }
});

const emit = defineEmits(['save', 'save-soul', 'sync', 'update', 'refresh', 'stop', 'cleanup']);
</script>

<template>
  <article class="room-settings-card room-hermes-card">
    <h2>智能体后台</h2>
    <div class="hermes-status-row">
      <span class="chip" :class="{ active: hermes.status === 'running' }">{{ statusLabel }}</span>
      <span class="field-hint">{{ statusHint }}</span>
    </div>
    <div class="form-grid hermes-simple-grid">
      <label class="check-row"><input v-model="hermes.enabled" type="checkbox"> 启用智能体后台</label>
      <label class="check-row"><input v-model="hermes.autoStart" type="checkbox"> 打开应用时自动准备</label>
      <label class="check-row"><input v-model="hermes.autoStop" type="checkbox"> 关闭应用时自动停止</label>
      <label class="check-row"><input v-model="hermes.fallbackEnabled" type="checkbox"> 后台不可用时继续普通聊天</label>
      <p class="field-hint">保存 LLM、TTS 或记忆设置后会自动同步给 Hermes。语音仍使用当前 TTS 设置，本地 GPT-SoVITS 也保留。</p>
      <div class="button-row">
        <button class="ghost-btn" type="button" @click="emit('save')">保存</button>
        <button class="primary-btn" type="button" @click="emit('sync')">立即准备</button>
        <button class="ghost-btn" type="button" @click="emit('update')">一键更新 Hermes</button>
        <button class="ghost-btn" type="button" @click="emit('refresh')">刷新状态</button>
        <button class="ghost-btn" type="button" @click="emit('stop')">停止</button>
        <button class="danger-btn" type="button" @click="emit('cleanup')">重置后台</button>
      </div>
    </div>

    <section class="soul-settings-block">
      <h3>八千代灵魂</h3>
      <div class="form-grid hermes-simple-grid">
        <label class="check-row"><input v-model="soul.enabled" type="checkbox"> 开启主动陪伴</label>
        <label class="check-row"><input v-model="soul.idleCareEnabled" type="checkbox"> 长时间未操作时关怀询问</label>
        <label class="check-row"><input v-model="soul.moodCareEnabled" type="checkbox"> 识别到低落情绪时主动安慰</label>
        <label class="check-row"><input v-model="soul.moodMusicEnabled" type="checkbox"> 心情低落时播放舒缓背景音</label>
        <label class="check-row"><input v-model="soul.proactiveTts" type="checkbox"> 主动消息也自动 TTS</label>
        <label>
          闲置关怀间隔（分钟）
          <input v-model.number="soul.idleMinutes" type="number" min="3" max="180" step="1">
        </label>
        <label>
          舒缓背景音音量
          <input v-model.number="soul.ambientVolume" type="range" min="0" max="80" step="1">
        </label>
        <p class="field-hint">舒缓背景音由应用本地合成，不访问外部音乐服务；主动关怀只基于当前房间事件和下方白名单数据。</p>
      </div>
    </section>

    <section class="soul-settings-block">
      <h3>数据安全白名单</h3>
      <p class="field-hint">Hermes 和八千代只能使用勾选的数据范围。API Key、token、cookie、密码、钥匙串、浏览器凭据、剪贴板和白名单外文件路径始终禁止读取或上传。</p>
      <div class="soul-whitelist-grid">
        <label
          v-for="item in dataAccessWhitelist"
          :key="item.id"
          class="check-row soul-whitelist-row"
        >
          <input v-model="soul.dataAccessAllowlist" type="checkbox" :value="item.id">
          <span>
            <strong>{{ item.label }}</strong>
            <small>{{ item.description }}</small>
          </span>
        </label>
      </div>
    </section>

    <section class="soul-settings-block">
      <h3>电脑操控权限</h3>
      <label class="check-row"><input v-model="soul.computerControlEnabled" type="checkbox"> 允许 Hermes 操控电脑（仅白名单动作）</label>
      <p class="field-hint">关闭时，涉及电脑操控、文件访问、终端执行、截图、键盘鼠标等请求不会交给 Hermes。开启后也只允许下面勾选的应用内安全动作。</p>
      <div class="soul-whitelist-grid" :class="{ disabled: !soul.computerControlEnabled }">
        <label
          v-for="item in computerControlWhitelist"
          :key="item.id"
          class="check-row soul-whitelist-row"
        >
          <input v-model="soul.computerControlAllowlist" type="checkbox" :value="item.id" :disabled="!soul.computerControlEnabled">
          <span>
            <strong>{{ item.label }}</strong>
            <small>{{ item.description }}</small>
          </span>
        </label>
      </div>
      <div class="button-row">
        <button class="primary-btn" type="button" @click="emit('save-soul')">保存灵魂与权限</button>
      </div>
    </section>
  </article>
</template>
