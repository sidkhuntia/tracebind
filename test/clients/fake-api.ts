import { vi } from 'vitest';

// Stand-in for @forge/api. `route` just joins the template; `fetch` and the product clients are spies.
export const fetchMock = vi.fn();
export const requestJira = vi.fn();
export const requestConfluence = vi.fn();

export const forgeApiModule = {
  fetch: fetchMock,
  route: (strings: TemplateStringsArray, ...values: unknown[]) => ({ value: strings.reduce((out, s, i) => `${out}${s}${values[i] === undefined ? '' : String(values[i])}`, '') }),
  default: {
    asApp: () => ({ requestJira, requestConfluence }),
    asUser: () => ({ requestJira, requestConfluence }),
  },
};

export function jsonResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) };
}

export const routeValue = (call: unknown[]) => (call[0] as { value: string }).value;
