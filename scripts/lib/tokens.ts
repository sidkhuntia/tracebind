const STOP = new Set([
  'the', 'and', 'for', 'with', 'when', 'after', 'into', 'from', 'under', 'add', 'use', 'fix',
  'not', 'are', 'was', 'but', 'all', 'per', 'its', 'has', 'have', 'than', 'then', 'they',
]);

export function tokenize(text: string): string[] {
  return text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOP.has(t))
    .map((t) => (t.endsWith('s') && t.length > 3 ? t.slice(0, -1) : t));
}

export function sharedTokens(a: string, b: string): string[] {
  const right = new Set(tokenize(b));
  return [...new Set(tokenize(a))].filter((t) => right.has(t));
}
