import { chatHandler } from './chatHandler';

export async function memoryHandler(context) {
  if (typeof context.runMemory === 'function') {
    const result = await context.runMemory(context);
    if (result?.reply) {
      return {
        type: 'memory',
        status: result.status || 'success',
        reply: result.reply,
        reason: result.reason || context.route.reason,
        usedTools: result.usedTools || [],
        metadata: {
          ...(result.metadata || {}),
          routeReason: context.route.reason,
          usedHermes: false
        }
      };
    }
  }

  const result = await chatHandler(context);
  return {
    ...result,
    type: 'memory',
    metadata: {
      ...(result.metadata || {}),
      memoryIntent: true
    }
  };
}
