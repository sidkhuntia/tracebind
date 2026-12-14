import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AsyncEvent } from '@forge/events';

vi.mock('../../src/scanner/scan-range', () => ({ scanRange: vi.fn() }));
vi.mock('../../src/storage/settings', () => ({ getScanState: vi.fn(), setScanState: vi.fn() }));

import { scanRange } from '../../src/scanner/scan-range';
import { parseScanJob, scanWorker } from '../../src/scanner/worker';
import { TracebindError } from '../../src/shared/errors';
import { getScanState, setScanState } from '../../src/storage/settings';

const body = { repo: { workspace: 'ws', slug: 'api' }, include: 'main', exclude: 'abc', sinceDays: 30 };
const event = (b: unknown, retryCount?: number) =>
  ({ body: b, queueName: 'scan-queue', jobId: 'j', eventId: 'e', ...(retryCount === undefined ? {} : { retryContext: { retryCount, retryReason: 'x', retryData: null } }) }) as unknown as AsyncEvent;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getScanState).mockResolvedValue({ lastHash: 'h' });
});

describe('parseScanJob', () => {
  it('accepts a full job', () => {
    expect(parseScanJob(body)).toEqual(body);
  });
  it.each([undefined, null, 'x', {}, { repo: { workspace: 'ws' }, include: 'main' }, { repo: body.repo }])(
    'rejects %j',
    (input) => {
      expect(parseScanJob(input)).toBeUndefined();
    },
  );
});

describe('scanWorker progress', () => {
  it('marks the repo as running before the scan starts', async () => {
    await scanWorker(event(body));
    expect(setScanState).toHaveBeenCalledWith(
      body.repo,
      expect.objectContaining({ lastHash: 'h', running: true, processed: 0, startedAt: expect.any(String) }),
    );
    const order = [vi.mocked(setScanState).mock.invocationCallOrder[0], vi.mocked(scanRange).mock.invocationCallOrder[0]];
    expect(order[0]).toBeLessThan(order[1]);
  });

  it('still scans when the progress write fails', async () => {
    vi.mocked(setScanState).mockRejectedValue(new Error('kvs down'));
    await expect(scanWorker(event(body))).resolves.toBeUndefined();
    expect(scanRange).toHaveBeenCalled();
  });
});

describe('scanWorker', () => {
  it('runs the scan from event.body', async () => {
    await expect(scanWorker(event(body))).resolves.toBeUndefined();
    expect(scanRange).toHaveBeenCalledWith(body);
  });

  it('ignores an invalid payload without throwing or retrying', async () => {
    await expect(scanWorker(event({ nope: true }))).resolves.toBeUndefined();
    expect(scanRange).not.toHaveBeenCalled();
  });

  it('records the error and does not retry for a non-retryable TracebindError', async () => {
    vi.mocked(scanRange).mockRejectedValue(new TracebindError('http_401', 'Bitbucket rejected the token'));
    await expect(scanWorker(event(body))).resolves.toBeUndefined();
    expect(setScanState).toHaveBeenLastCalledWith(
      body.repo,
      expect.objectContaining({ lastHash: 'h', lastError: 'Bitbucket rejected the token', running: false }),
    );
  });

  it('retries temporary upstream failures within the same retry budget', async () => {
    vi.mocked(scanRange).mockRejectedValue(new TracebindError('http_503', 'Unavailable'));
    expect(await scanWorker(event(body))).toMatchObject({ _retry: true });
    expect(await scanWorker(event(body, 3))).toBeUndefined();
  });

  it('requests a retry on rate limiting', async () => {
    vi.mocked(scanRange).mockRejectedValue(new TracebindError('http_429', 'slow down'));
    expect(await scanWorker(event(body))).toMatchObject({ _retry: true });
  });

  it('retries unknown errors a bounded number of times and hides details', async () => {
    vi.mocked(scanRange).mockRejectedValue(new Error('secret internals'));
    expect(await scanWorker(event(body, 0))).toMatchObject({ _retry: true });
    expect(await scanWorker(event(body, 3))).toBeUndefined();
    expect(vi.mocked(setScanState).mock.calls.at(-1)?.[1].lastError).not.toContain('secret internals');
  });

  it('survives a failure while recording the error', async () => {
    vi.mocked(scanRange).mockRejectedValue(new TracebindError('http_404', 'gone'));
    vi.mocked(setScanState).mockRejectedValue(new Error('kvs down'));
    await expect(scanWorker(event(body))).resolves.toBeUndefined();
  });
});
