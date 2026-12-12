import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@forge/llm', () => ({ chat: vi.fn() }));

import { chat } from '@forge/llm';
import { rankWithLlm } from '../../src/ranking/llm-client';

const prompt = { system: 'sys', user: 'usr' };
const reply = (content: unknown) => ({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }], usage: { input_tokens: 10, output_tokens: 5 } });

beforeEach(() => {
  vi.resetAllMocks();
});

describe('rankWithLlm', () => {
  it('sends the haiku model with a token cap and no sampling parameters', async () => {
    vi.mocked(chat).mockResolvedValue(reply('{"suggestions":[]}') as never);
    await rankWithLlm(prompt);
    const request = vi.mocked(chat).mock.calls[0]?.[0];
    expect(request).toEqual({
      model: 'claude-haiku-5-5',
      messages: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'usr' }],
      max_completion_tokens: 400,
    });
  });

  it('joins text parts and reports token usage', async () => {
    vi.mocked(chat).mockResolvedValue(reply([{ type: 'text', text: '{"a":' }, { type: 'text', text: '1}' }]) as never);
    expect(await rankWithLlm(prompt)).toEqual({ text: '{"a":1}', inputTokens: 10, outputTokens: 5 });
  });

  it('throws on an empty answer', async () => {
    vi.mocked(chat).mockResolvedValue(reply('  ') as never);
    await expect(rankWithLlm(prompt)).rejects.toThrow('empty');
  });
});
