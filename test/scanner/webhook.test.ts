import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
vi.mock('@forge/events', () => ({
  Queue: class {
    push = push;
  },
}));
vi.mock('../../src/storage/settings', () => ({ getProjectForRepo: vi.fn() }));

import { getProjectForRepo } from '../../src/storage/settings';
import { handleBitbucketWebhook } from '../../src/scanner/webhook';

const SECRET = "It's a Secret to Everybody";
const sign = (body: string) => `sha256=${createHmac('sha256', SECRET).update(body).digest('hex')}`;

const payload = (changes: unknown[], repository: unknown = { full_name: 'ws/api' }) =>
  JSON.stringify({ repository, push: { changes } });

const branchChange = {
  new: { type: 'branch', name: 'main', target: { hash: 'newhash' } },
  old: { type: 'branch', name: 'main', target: { hash: 'oldhash' } },
};

const request = (body: string, headers: Record<string, string[]> = {}) => ({
  method: 'POST',
  body,
  headers: { 'X-Hub-Signature': [sign(body)], 'X-Event-Key': ['repo:push'], ...headers },
});

beforeEach(() => {
  push.mockReset();
  vi.mocked(getProjectForRepo).mockReset().mockResolvedValue('SHOP');
  process.env.BITBUCKET_WEBHOOK_SECRET = SECRET;
});

describe('handleBitbucketWebhook', () => {
  it('matches the documented Bitbucket HMAC test vector', () => {
    const expected = 'sha256=a4771c39fbe90f317c7824e83ddef3caae9cb3d976c214ace1f2937e133263c9';
    expect(sign('Hello World!')).toBe(expected);
  });

  it('returns 401 for a bad signature and never enqueues', async () => {
    const res = await handleBitbucketWebhook(request(payload([branchChange]), { 'X-Hub-Signature': ['sha256=bad'] }));
    expect(res).toEqual({ statusCode: 401, headers: { 'Content-Type': ['text/plain'] }, body: 'Invalid signature' });
    expect(push).not.toHaveBeenCalled();
  });

  it('returns 401 when the signature header is missing', async () => {
    const body = payload([branchChange]);
    const res = await handleBitbucketWebhook({ body, headers: { 'x-event-key': ['repo:push'] } });
    expect(res.statusCode).toBe(401);
  });

  it('returns 401 for a same-length but wrong signature', async () => {
    const body = payload([branchChange]);
    const wrong = sign(body).replace(/.$/, (c) => (c === '0' ? '1' : '0'));
    const res = await handleBitbucketWebhook(request(body, { 'X-Hub-Signature': [wrong] }));
    expect(res.statusCode).toBe(401);
  });

  it('accepts any header casing', async () => {
    const body = payload([branchChange]);
    const res = await handleBitbucketWebhook({
      body,
      headers: { 'x-hub-signature': [sign(body)], 'X-EVENT-KEY': ['repo:push'] },
    });
    expect(res.statusCode).toBe(202);
  });

  it('ignores other events with 202', async () => {
    const res = await handleBitbucketWebhook(request(payload([branchChange]), { 'X-Event-Key': ['repo:fork'] }));
    expect(res.statusCode).toBe(202);
    expect(push).not.toHaveBeenCalled();
  });

  it('returns 202 "Repo not connected" for unknown repos', async () => {
    vi.mocked(getProjectForRepo).mockResolvedValue(undefined);
    const res = await handleBitbucketWebhook(request(payload([branchChange])));
    expect(res).toMatchObject({ statusCode: 202, body: 'Repo not connected' });
    expect(push).not.toHaveBeenCalled();
  });

  it('enqueues one job per branch change', async () => {
    const other = { new: { type: 'branch', name: 'dev', target: { hash: 'h2' } }, old: null };
    const res = await handleBitbucketWebhook(request(payload([branchChange, other])));
    expect(res.statusCode).toBe(202);
    expect(push).toHaveBeenCalledWith([
      { body: { repo: { workspace: 'ws', slug: 'api' }, include: 'newhash', exclude: 'oldhash', branch: 'main' } },
      { body: { repo: { workspace: 'ws', slug: 'api' }, include: 'h2', branch: 'dev', sinceDays: 90 } },
    ]);
  });

  it('skips deleted branches and tags', async () => {
    const deleted = { new: null, old: { type: 'branch', name: 'x', target: { hash: 'h' } } };
    const tag = { new: { type: 'tag', name: 'v1', target: { hash: 'h' } } };
    const res = await handleBitbucketWebhook(request(payload([deleted, tag])));
    expect(res.body).toBe('Queued 0 scan(s)');
    expect(push).not.toHaveBeenCalled();
  });

  it('falls back to workspace.slug plus repo slug', async () => {
    const repository = { workspace: { slug: 'ws2' }, slug: 'svc', name: 'Svc' };
    await handleBitbucketWebhook(request(payload([branchChange], repository)));
    expect(getProjectForRepo).toHaveBeenCalledWith({ workspace: 'ws2', slug: 'svc' });
  });

  it('tolerates malformed change entries', async () => {
    const res = await handleBitbucketWebhook(request(payload([42, null, { new: 'x' }, { new: { type: 'branch' } }])));
    expect(res.statusCode).toBe(202);
    expect(push).not.toHaveBeenCalled();
  });

  it('returns 400 for a signed non-JSON body', async () => {
    const res = await handleBitbucketWebhook(request('not json'));
    expect(res.statusCode).toBe(400);
  });

  it('returns 500 with a fix hint when the secret is not configured', async () => {
    delete process.env.BITBUCKET_WEBHOOK_SECRET;
    const res = await handleBitbucketWebhook(request(payload([branchChange])));
    expect(res.statusCode).toBe(500);
    expect(res.body).toContain('BITBUCKET_WEBHOOK_SECRET');
  });
});
