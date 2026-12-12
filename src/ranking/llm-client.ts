import { chat } from '@forge/llm';
import type { Message } from '@forge/llm';
import { TracebindError } from '../shared/errors';
import type { Prompt } from './llm';

export const RANKING_MODEL = 'claude-haiku-5-5';
const MAX_COMPLETION_TOKENS = 400;

export interface LlmReply {
  text: string;
  inputTokens?: number;
  outputTokens?: number;
}

function contentToText(content: Message['content']): string {
  if (typeof content === 'string') return content;
  return content.map((part) => (part.type === 'text' ? part.text : '')).join('');
}

// 5.x models reject temperature and top_p, so only the token cap is sent.
export async function rankWithLlm(prompt: Prompt): Promise<LlmReply> {
  const response = await chat({
    model: RANKING_MODEL,
    messages: [
      { role: 'system', content: prompt.system },
      { role: 'user', content: prompt.user },
    ],
    max_completion_tokens: MAX_COMPLETION_TOKENS,
  });
  const message = response.choices[0]?.message;
  const text = message ? contentToText(message.content) : '';
  if (!text.trim()) throw new TracebindError('llm_empty', 'The language model returned an empty answer.');
  return { text, inputTokens: response.usage?.input_tokens, outputTokens: response.usage?.output_tokens };
}
