export interface KeyToken {
  raw: string;
  prefix: string;
  number: number;
  exactUpper: boolean;
}

const KEY_PATTERN = /\b([A-Za-z][A-Za-z0-9_]{1,9})-(\d{1,6})\b/g;

export function extractKeyTokens(text: string): KeyToken[] {
  const tokens: KeyToken[] = [];
  for (const match of text.matchAll(KEY_PATTERN)) {
    const [raw, rawPrefix, digits] = match;
    tokens.push({
      raw,
      prefix: rawPrefix.toUpperCase(),
      number: Number(digits),
      exactUpper: rawPrefix === rawPrefix.toUpperCase(),
    });
  }
  return tokens;
}
