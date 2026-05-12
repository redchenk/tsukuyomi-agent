export async function agentHandler(context) {
  try {
    const result = await context.runAgent(context);
    if (result?.reply) {
      return {
        type: context.route.type,
        status: 'success',
        reply: result.reply,
        reason: context.route.reason,
        usedTools: result.usedTools || [],
        metadata: {
          ...(result.metadata || {}),
          routeReason: context.route.reason,
          usedHermes: true
        }
      };
    }
    throw new Error(result?.reason || 'Hermes 未接管本次任务');
  } catch (error) {
    if (context.fallbackEnabled === false) throw error;
    const fallback = await context.runChat({ ...context, fallbackError: error });
    return {
      type: context.route.type,
      status: 'fallback',
      reply: fallback?.reply || '',
      reason: error?.message || String(error),
      usedTools: fallback?.usedTools || [],
      metadata: {
        ...(fallback?.metadata || {}),
        routeReason: context.route.reason,
        fallbackReason: error?.message || String(error),
        usedHermes: false
      }
    };
  }
}
