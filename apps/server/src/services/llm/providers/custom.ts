// Any OpenAI-compatible endpoint. Base URL and key come from CUSTOM_BASE_URL / CUSTOM_API_KEY;
// enabled only when both are set (Req 1.7). Embeddings are attempted too (many local servers,
// e.g. Ollama, expose /embeddings).
import { openAiCompatibleProvider } from './openai-compatible';

export const custom = openAiCompatibleProvider('custom', null, true);
