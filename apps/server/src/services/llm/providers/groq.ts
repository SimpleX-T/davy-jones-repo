import { openAiCompatibleProvider } from './openai-compatible';

export const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
export const groq = openAiCompatibleProvider('groq', GROQ_BASE_URL);
