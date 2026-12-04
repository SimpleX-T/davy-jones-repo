// Hugging Face Inference Providers router (OpenAI-compatible Chat Completions).
// Uses HUGGINGFACE_API_KEY or HF_TOKEN from the environment.
import { openAiCompatibleProvider } from './openai-compatible';

export const HUGGINGFACE_BASE_URL = 'https://router.huggingface.co/v1';
export const huggingface = openAiCompatibleProvider('huggingface', HUGGINGFACE_BASE_URL);
