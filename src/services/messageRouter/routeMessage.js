import { classifyMessage, routeUsesHermes } from './classifyMessage';
import { agentHandler } from './handlers/agentHandler';
import { chatHandler } from './handlers/chatHandler';
import { fallbackHandler } from './handlers/fallbackHandler';
import { memoryHandler } from './handlers/memoryHandler';
import { searchHandler } from './handlers/searchHandler';
import { visionHandler } from './handlers/visionHandler';

function pickHandler(type) {
  if (type === 'agent') return agentHandler;
  if (type === 'vision') return visionHandler;
  if (type === 'search') return searchHandler;
  if (type === 'memory') return memoryHandler;
  return chatHandler;
}

export async function routeMessage(input = {}) {
  const route = input.route || classifyMessage(input);
  const createRoomContext = input.createRoomContext || (async () => '');
  const roomContext = await createRoomContext({
    route,
    skipTools: routeUsesHermes(route.type)
  });
  const context = {
    ...input,
    route,
    roomContext
  };

  try {
    const handler = pickHandler(route.type);
    return await handler(context);
  } catch (error) {
    return fallbackHandler(error, context);
  }
}
