import { TracebindError, httpStatusToError } from '../shared/errors';

// Builds the standard HTTP error and appends a product-specific fix when we know one.
export function apiError(product: string, status: number, extra?: string): TracebindError {
  const base = httpStatusToError(product, status);
  return extra ? new TracebindError(base.code, `${base.userMessage} ${extra}`) : base;
}
