import { describe, expect, it } from 'vitest';
import { TracebindError, fail, httpStatusToError, ok, toUserMessage } from '../../src/shared/errors';

describe('errors', () => {
  it('returns the user message of a TracebindError', () => {
    expect(toUserMessage(new TracebindError('x', 'Fix the token.'))).toBe('Fix the token.');
  });

  it('hides the details of unknown errors', () => {
    const message = toUserMessage(new Error('secret internal detail'));
    expect(message).not.toContain('secret');
    expect(message).toContain('forge logs');
  });

  it('wraps values in Result helpers', () => {
    expect(ok(1)).toEqual({ ok: true, data: 1 });
    expect(fail(new TracebindError('x', 'Nope.'))).toEqual({ ok: false, error: 'Nope.' });
  });

  it('maps HTTP statuses to a product name and fix hint', () => {
    const err = httpStatusToError('Bitbucket', 401);
    expect(err.code).toBe('http_401');
    expect(err.userMessage).toMatch(/^Bitbucket \(401\) rejected the token/);
    expect(httpStatusToError('Bitbucket', 429).userMessage).toMatch(/rate limiting/);
  });

  it('falls back to a generic hint for other statuses', () => {
    expect(httpStatusToError('Jira', 500).userMessage).toMatch(/^Jira \(500\) returned an unexpected error/);
  });
});
