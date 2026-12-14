import TestRenderer, { act } from 'react-test-renderer';
import type { ReactTestInstance } from 'react-test-renderer';
import type { CommitRow } from '../../src/shared/types';

// Silences React's act() environment warning for these renderers.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export function row(id: string, extra: Partial<CommitRow> = {}): CommitRow {
  return {
    id,
    shortHash: id.slice(0, 7),
    url: `https://bitbucket.org/acme/shop/commits/${id}`,
    firstLine: `Commit ${id}`,
    authorName: 'Dev',
    date: '2026-12-01T00:00:00Z',
    status: 'nokey',
    badKeys: [],
    resolution: 'open',
    repo: 'acme/shop',
    ...extra,
  };
}

export const withSuggestion = (confidence: number, issueKey = 'SHOP-1'): Partial<CommitRow> => ({
  topSuggestion: { issueKey, summary: 'Checkout fails', confidence, reason: 'Shares "checkout"' },
  suggestionSource: 'llm',
  suggestionCount: 1,
});

export function textOf(node: ReactTestInstance | string): string {
  if (typeof node === 'string') return node;
  return node.children.map(textOf).join('');
}

// The UI Kit components render as host elements named after the component ("Button", "Lozenge", ...).
export const all = (renderer: TestRenderer.ReactTestRenderer, type: string) => renderer.root.findAll((n) => n.type === type);
export const texts = (renderer: TestRenderer.ReactTestRenderer, type: string) => all(renderer, type).map(textOf);
export const button = (renderer: TestRenderer.ReactTestRenderer, label: string) => all(renderer, 'Button').find((b) => textOf(b) === label);
export const has = (renderer: TestRenderer.ReactTestRenderer, type: string, label: string) => texts(renderer, type).includes(label);

export function render(element: Parameters<typeof TestRenderer.create>[0]): TestRenderer.ReactTestRenderer {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(element);
  });
  return renderer;
}

// Lets pending promises (mocked resolver calls) settle inside act().
export async function flush(times = 3): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

export function press(node: ReactTestInstance | undefined, ...args: unknown[]): void {
  if (!node) throw new Error('Element not found');
  act(() => {
    (node.props.onClick as (...a: unknown[]) => void)(...args);
  });
}
