import { openAiCompatibleProvider } from './openai-compatible';

export const CEREBRAS_BASE_URL = 'https://api.cerebras.ai/v1';
export const cerebras = openAiCompatibleProvider('cerebras', CEREBRAS_BASE_URL);
