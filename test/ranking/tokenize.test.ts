import { describe, expect, it } from 'vitest';
import { pathTokens, tokenize } from '../../src/ranking/tokenize';

describe('tokenize', () => {
  it('splits on punctuation and camelCase, lowercases, drops stopwords and short tokens', () => {
    expect(tokenize('Fix: update sessionCookie handling in auth_redirect-flow')).toEqual([
      'session',
      'cookie',
      'handling',
      'auth',
      'redirect',
      'flow',
    ]);
  });

  it('singularizes trailing s but keeps ss', () => {
    expect(tokenize('payments address')).toEqual(['payment', 'address']);
  });

  it('keeps first-seen order without duplicates and is deterministic', () => {
    const text = 'cart Cart carts checkout cart';
    expect(tokenize(text)).toEqual(['cart', 'checkout']);
    expect(tokenize(text)).toEqual(tokenize(text));
  });

  it('splits acronym boundaries', () => {
    expect(tokenize('parseHTTPResponse')).toEqual(['parse', 'http', 'response']);
  });

  it('returns nothing for noise only', () => {
    expect(tokenize('wip: fix it')).toEqual([]);
  });
});

describe('pathTokens', () => {
  it('drops directory and extension noise', () => {
    expect(pathTokens(['src/payments/stripeWebhook.ts', 'test/payments/index.test.ts'])).toEqual([
      'payment',
      'stripe',
      'webhook',
    ]);
  });
});
