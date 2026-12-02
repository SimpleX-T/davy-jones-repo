// Gemini through its OpenAI-compatible endpoint (chat + embeddings).
import { openAiCompatibleProvider } from './openai-compatible';

export const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai';
export const gemini = openAiCompatibleProvider('gemini', GEMINI_BASE_URL, true);
