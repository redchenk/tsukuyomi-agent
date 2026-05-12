import { agentHandler } from './agentHandler';

export async function searchHandler(context) {
  return agentHandler(context);
}
