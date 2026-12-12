import type { Result } from './types';

export class TracebindError extends Error {
  readonly code: string;
  readonly userMessage: string;

  constructor(code: string, userMessage: string) {
    super(userMessage);
    this.name = 'TracebindError';
    this.code = code;
    this.userMessage = userMessage;
  }
}

const GENERIC_MESSAGE = 'Something went wrong in Tracebind. Check forge logs for details, then try again.';

export function toUserMessage(err: unknown): string {
  return err instanceof TracebindError ? err.userMessage : GENERIC_MESSAGE;
}

export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

export function fail(err: unknown): Result<never> {
  return { ok: false, error: toUserMessage(err) };
}

const STATUS_HINTS: Record<number, string> = {
  401: 'rejected the token. Check the token has the required scope and has not expired, then run forge deploy.',
  403: 'denied access. Check the token has the required scope and can see this resource.',
  404: 'could not find that resource. Check the workspace and repository names.',
  429: 'is rate limiting requests. Wait a minute and try again.',
};

export function httpStatusToError(product: string, status: number): TracebindError {
  const hint = STATUS_HINTS[status] ?? 'returned an unexpected error. Try again, and check forge logs if it persists.';
  return new TracebindError(`http_${status}`, `${product} (${status}) ${hint}`);
}
