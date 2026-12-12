import { vi } from 'vitest';

// In-memory stand-in for @forge/kvs. Query supports where/beginsWith, limit and cursor like the real one.
export const store = new Map<string, unknown>();

class FakeQuery {
  private prefix = '';
  private max = 10;
  private start = 0;

  where(_field: 'key', condition: { beginsWith: string }): this {
    this.prefix = condition.beginsWith;
    return this;
  }

  limit(n: number): this {
    this.max = n;
    return this;
  }

  cursor(c: string): this {
    this.start = Number(c);
    return this;
  }

  async getMany<T>(): Promise<{ results: { key: string; value: T }[]; nextCursor?: string }> {
    const keys = [...store.keys()].filter((k) => k.startsWith(this.prefix)).sort();
    const slice = keys.slice(this.start, this.start + this.max);
    const results = slice.map((key) => ({ key, value: store.get(key) as T }));
    const end = this.start + this.max;
    return { results, nextCursor: end < keys.length ? String(end) : undefined };
  }
}

export const kvsModule = {
  kvs: {
    get: vi.fn(async (key: string) => store.get(key)),
    set: vi.fn(async (key: string, value: unknown) => {
      store.set(key, JSON.parse(JSON.stringify(value)));
    }),
    delete: vi.fn(async (key: string) => {
      store.delete(key);
    }),
    query: vi.fn(() => new FakeQuery()),
  },
  WhereConditions: { beginsWith: (value: string) => ({ beginsWith: value }) },
};
