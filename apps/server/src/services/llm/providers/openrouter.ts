import { openAiCompatibleProvider } from './openai-compatible';

export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
export const openrouter = openAiCompatibleProvider('openrouter', OPENROUTER_BASE_URL);
