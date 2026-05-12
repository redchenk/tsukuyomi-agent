export function fallbackHandler(error, context = {}) {
  return {
    type: context.route?.type || 'chat',
    status: 'error',
    reply: '',
    reason: error?.message || String(error || '消息处理失败'),
    metadata: {
      routeReason: context.route?.reason || '',
      error: error?.message || String(error || '')
    }
  };
}
