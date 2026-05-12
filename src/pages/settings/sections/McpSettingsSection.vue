<script setup>
defineProps({
  mcp: { type: Object, required: true }
});

const emit = defineEmits(['apply-provider', 'save', 'test']);
</script>

<template>
  <article class="room-settings-card advanced-settings-card">
    <h2>MCP 工具接入</h2>
    <div class="form-grid">
      <label class="check-row"><input v-model="mcp.enabled" type="checkbox"> 允许 LLM 调用 MCP 工具</label>
      <label>提供商
        <select v-model="mcp.provider" @change="emit('apply-provider', mcp.provider)">
          <option value="custom">自定义 MCP</option>
          <option value="minimax-global">MiniMax MCP JS - Global</option>
          <option value="minimax-mainland">MiniMax MCP JS - Mainland</option>
          <option value="minimax-token-plan">MiniMax Token Plan MCP</option>
        </select>
      </label>
      <label>MCP HTTP 端点<input v-model="mcp.endpoint" type="text" placeholder="https://example.com/mcp"></label>
      <label>鉴权头<input v-model="mcp.authHeader" type="text" placeholder="Authorization"></label>
      <label>访问密钥<input v-model="mcp.apiKey" type="password" placeholder="Bearer ..."></label>
      <template v-if="mcp.provider.startsWith('minimax')">
        <label>MiniMax API Host<input v-model="mcp.apiHost" type="text" placeholder="https://api.minimaxi.chat"></label>
        <label>输出目录 / Base Path<input v-model="mcp.basePath" type="text" placeholder="可选，留空由 MCP 服务决定"></label>
        <label>资源模式
          <select v-model="mcp.resourceMode">
            <option value="url">url</option>
            <option value="local">local</option>
          </select>
        </label>
      </template>
      <label>工具白名单<input v-model="mcp.toolAllowlist" type="text" placeholder="留空允许全部，或用逗号分隔工具名"></label>
      <p class="field-hint">MCP 请求由浏览器直接发出，端点需要支持 CORS 与 JSON-RPC 的 tools/list、tools/call。MiniMax MCP JS 预设按 REST 模式传 meta.auth；Token Plan MCP 使用本站受限桥接 /api/mcp/token-plan，后端只启动官方 minimax-coding-plan-mcp，不会请求任意地址。</p>
      <div v-if="mcp.tools.length" class="mcp-tool-list">
        <span v-for="tool in mcp.tools" :key="tool.name" class="chip">{{ tool.name }}</span>
      </div>
      <div class="button-row">
        <button class="primary-btn" type="button" @click="emit('save')">保存 MCP</button>
        <button class="ghost-btn" type="button" @click="emit('test')">测试并发现工具</button>
      </div>
    </div>
  </article>
</template>
