export async function chatHandler(context) {
  const result = await context.runChat(context);
  return {
    type: context.route.type,
    status: result?.status || 'success',
    reply: result?.reply || '',
    reason: result?.reason || context.route.reason,
    usedTools: result?.usedTools || [],
    metadata: {
      ...(result?.metadata || {}),
      routeReason: context.route.reason,
      usedHermes: false
    }
  };
}
