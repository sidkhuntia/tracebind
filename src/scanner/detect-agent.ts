// Detects commits written by an AI coding agent or an automation bot.
//
// Signals, strongest first:
//   1. `Co-Authored-By:` trailers naming a known tool or a known agent email.
//   2. "Generated with [Claude Code]" / "🤖 Generated with ..." footer lines.
//   3. The commit author itself (a "[bot]" account, a known bot, "Name (aider)").
//
// The rules are deliberately conservative: a human called "Claude Smith" or "Devin Patel"
// must never be labelled an agent unless a trailer or footer says so.

interface AgentRule {
  agent: string;
  /** Matches a full display name. Safe to use on commit authors. */
  name?: RegExp;
  /** Looser display-name match, only used for Co-Authored-By trailers (which are explicit by nature). */
  trailerName?: RegExp;
  /** Matches an email address. */
  email?: RegExp;
}

const RULES: AgentRule[] = [
  {
    agent: 'Claude Code',
    // "Claude Opus 4.5", "Claude Code", "Claude Sonnet 5.5 (1M context)", but not "Claude Smith".
    name: /^claude(?:\s+(?:code|opus|sonnet|haiku|fable|ai|\d[\w.-]*|\(.*?\)))+$/i,
    trailerName: /^claude(?:\s+(?:code|opus|sonnet|haiku|fable|ai|\d[\w.-]*|\(.*?\)))*$/i,
    email: /@anthropic\.com$/i,
  },
  {
    agent: 'GitHub Copilot',
    name: /^(?:github\s+)?copilot(?:\s+(?:coding\s+agent|swe\s+agent))?(?:\[bot\])?$|^copilot-swe-agent/i,
    email: /(?:^|\+)copilot(?:-swe-agent)?(?:\[bot\])?@/i,
  },
  { agent: 'Cursor', name: /^cursor(?:\s+agent)?(?:\[bot\])?$/i, email: /^cursoragent@cursor\.com$/i },
  {
    agent: 'Codex',
    name: /^(?:chatgpt\s+)?codex\b|codex\s+connector/i,
    email: /^noreply@openai\.com$|^codex@openai\.com$/i,
  },
  {
    agent: 'Devin',
    name: /devin-ai-integration|^devin\s+ai$|^devin\[bot\]$/i,
    trailerName: /^devin(?:\s+ai)?(?:\[bot\])?$|devin-ai-integration/i,
    email: /devin-ai-integration|@cognition\.ai$/i,
  },
  {
    agent: 'Aider',
    // Aider appends " (aider)" to the author name, or writes "aider (model)" in the trailer.
    name: /\(aider(?:[^)]*)\)\s*$|^aider\b/i,
    email: /@aider\.chat$/i,
  },
  { agent: 'Gemini', name: /^gemini(?:[\s-](?:code[\s-]assist|cli))?(?:\[bot\])?$|gemini-code-assist/i, email: /gemini-code-assist/i },
  { agent: 'Amazon Q', name: /^amazon[\s-]?q(?:[\s-]developer)?(?:\[bot\])?$|amazon-q-developer/i, email: /amazon-q-developer/i },
  { agent: 'Dependabot', name: /dependabot/i, email: /dependabot/i },
  { agent: 'Renovate', name: /renovate/i, email: /renovate/i },
];

const GENERIC_BOT = 'Bot';
const GENERIC_AGENT = 'AI agent';

const TRAILER = /^[ \t>]*co-authored-by:[ \t]*(.+)$/gim;
const FOOTER_TOOL = /generated\s+(?:with|by)\s+\[?\s*(claude\s+code|github\s+copilot|copilot|cursor|codex|devin|aider|gemini(?:\s+cli)?|amazon\s+q)/i;
const ROBOT_FOOTER = /\u{1F916}\s*generated\s+(?:with|by)/iu;

interface Identity {
  name: string;
  email: string;
}

function parseIdentity(value: string): Identity {
  const match = /^(.*?)\s*<([^>]*)>\s*$/.exec(value.trim());
  return match ? { name: match[1].trim(), email: match[2].trim() } : { name: value.trim(), email: '' };
}

function matchIdentity(who: Identity, loose: boolean): string | undefined {
  for (const rule of RULES) {
    const nameRe = loose ? (rule.trailerName ?? rule.name) : rule.name;
    if ((nameRe && who.name && nameRe.test(who.name)) || (rule.email && who.email && rule.email.test(who.email))) {
      return rule.agent;
    }
  }
  return undefined;
}

function isGenericBot(who: Identity): boolean {
  return /\[bot\]/i.test(who.name) || /\[bot\]/i.test(who.email);
}

function fromTrailers(message: string): string | undefined {
  for (const match of message.matchAll(TRAILER)) {
    const who = parseIdentity(match[1]);
    const known = matchIdentity(who, true);
    if (known) return known;
    // Humans pair-program via trailers too, so only an explicit "[bot]" account counts here.
    if (isGenericBot(who)) return GENERIC_BOT;
  }
  return undefined;
}

function fromFooter(message: string): string | undefined {
  const tool = FOOTER_TOOL.exec(message);
  if (tool) {
    const named = matchIdentity({ name: tool[1].replace(/\s+/g, ' '), email: '' }, true);
    return named ?? GENERIC_AGENT;
  }
  return ROBOT_FOOTER.test(message) ? GENERIC_AGENT : undefined;
}

/**
 * Returns the display name of the AI agent or bot that wrote a commit, or undefined for a human.
 * `authorEmail` is optional because not every source exposes it.
 */
export function detectAgent(message: string, authorName: string, authorEmail?: string): string | undefined {
  const author: Identity = { name: (authorName ?? '').trim(), email: (authorEmail ?? '').trim() };
  return (
    fromTrailers(message ?? '') ??
    fromFooter(message ?? '') ??
    matchIdentity(author, false) ??
    (isGenericBot(author) ? GENERIC_BOT : undefined)
  );
}
