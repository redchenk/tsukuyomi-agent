function trimText(value) {
  return String(value ?? '').trim();
}

export function buildMemoryProfile(settings = {}, runtime = {}) {
  const enabled = settings.enabled !== false;

  return {
    enabled,
    mode: enabled ? 'post-turn' : 'off',
    backend: trimText(runtime.memoryBackend) || 'app-managed',
    scope: trimText(runtime.memoryScope) || 'current-user',
    syncToHermes: Boolean(runtime.hermesEnabled) && enabled,
    serverMemoryAvailable: Boolean(runtime.serverMemoryAvailable)
  };
}

export function buildMemorySyncEnvelope(transcript = {}) {
  return {
    userMessage: trimText(transcript.userMessage),
    assistantReply: trimText(transcript.assistantReply),
    attachments: Array.isArray(transcript.attachments) ? transcript.attachments : []
  };
}
