export interface AdfMark { type: 'link'; attrs: { href: string } }
export interface AdfInline { type: 'text' | 'hardBreak'; text?: string; marks?: AdfMark[] }
export interface AdfParagraph { type: 'paragraph'; content: AdfInline[] }
export interface AdfDoc { type: 'doc'; version: 1; content: AdfParagraph[] }

const URL_PATTERN = /https?:\/\/[^\s<>]+/g;
const TRAILING_PUNCTUATION = /[.,;:!?)\]}'"]+$/;
const BLANK_LINE = /\n[ \t]*\n/;

function textNode(text: string, href?: string): AdfInline {
  return href ? { type: 'text', text, marks: [{ type: 'link', attrs: { href } }] } : { type: 'text', text };
}

function inlineNodes(line: string): AdfInline[] {
  const nodes: AdfInline[] = [];
  let cursor = 0;
  for (const match of line.matchAll(URL_PATTERN)) {
    const start = match.index ?? 0;
    const url = match[0].replace(TRAILING_PUNCTUATION, '');
    if (start > cursor) nodes.push(textNode(line.slice(cursor, start)));
    nodes.push(textNode(url, url));
    cursor = start + url.length;
  }
  if (cursor < line.length) nodes.push(textNode(line.slice(cursor)));
  return nodes;
}

function paragraphNode(block: string): AdfParagraph {
  const content: AdfInline[] = [];
  block.split('\n').forEach((line, index) => {
    if (index > 0) content.push({ type: 'hardBreak' });
    content.push(...inlineNodes(line));
  });
  return { type: 'paragraph', content };
}

export function plainTextToAdf(text: string): AdfDoc {
  const blocks = text.replace(/\r\n?/g, '\n').trim().split(BLANK_LINE).filter((block) => block.trim() !== '');
  return { type: 'doc', version: 1, content: blocks.map(paragraphNode) };
}
