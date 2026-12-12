import { Queue } from '@forge/events';
import type { ScanJob } from '../shared/types';

export const SCAN_QUEUE_KEY = 'scan-queue';
const MAX_EVENTS_PER_PUSH = 50;

export async function enqueueScans(jobs: ScanJob[]): Promise<number> {
  const queue = new Queue({ key: SCAN_QUEUE_KEY });
  for (let i = 0; i < jobs.length; i += MAX_EVENTS_PER_PUSH) {
    await queue.push(jobs.slice(i, i + MAX_EVENTS_PER_PUSH).map((job) => ({ body: { ...job } })));
  }
  return jobs.length;
}
