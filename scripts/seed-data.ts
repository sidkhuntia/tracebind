export type Category =
  | 'linked'
  | 'lowercase'
  | 'transposed'
  | 'nonexistent'
  | 'branch-only'
  | 'nokey'
  | 'noise';

export interface SeedIssue {
  index: number;
  summary: string;
  description: string;
  labels: string[];
}

export interface SeedAuthor {
  name: string;
  email: string;
}

export interface SeedFile {
  path: string;
  append?: boolean;
}

export interface SeedCommit {
  category: Category;
  message: string;
  files: SeedFile[];
  author: SeedAuthor;
  daysAgo: number;
  hour: number;
  branch?: string;
  expectedIssue?: number;
}

export const EXPECTED_COUNTS: Record<Category, number> = {
  linked: 16,
  lowercase: 4,
  transposed: 3,
  nonexistent: 2,
  'branch-only': 1,
  nokey: 12,
  noise: 2,
};

export const AUTHORS: SeedAuthor[] = [
  { name: 'Priya Nair', email: 'priya.nair@example.com' },
  { name: 'Marcus Webb', email: 'marcus.webb@example.com' },
  { name: 'Lena Okafor', email: 'lena.okafor@example.com' },
];

const issue = (
  index: number,
  summary: string,
  description: string,
  labels: string[],
): SeedIssue => ({ index, summary, description, labels });

// Labels only: team-managed Jira projects may not have components enabled.
export const ISSUES: SeedIssue[] = [
  issue(1, 'Login redirect loops when session expires', 'Users with an expired session bounce between /login and /account forever instead of landing on the login form once.', ['auth', 'session']),
  issue(2, 'Add rate limiting to checkout', 'Checkout accepts unlimited requests per client. Add a per-IP limit and return 429 with a Retry-After header.', ['checkout', 'rate-limit']),
  issue(3, 'Cart total ignores discount codes', 'Discount codes validate but the cart total still shows the undiscounted price.', ['cart', 'discount']),
  issue(4, 'Flaky test in orders export', 'The orders export test fails roughly one run in ten because it depends on the wall clock.', ['orders', 'export', 'tests']),
  issue(5, 'Upgrade Stripe SDK to v15', 'Move the checkout payment code to the v15 SDK and update payment intent types.', ['stripe', 'payments', 'checkout']),
  issue(6, 'Password reset email links expire too early', 'Reset links stop working after five minutes. Extend the lifetime and keep tokens single use.', ['auth', 'email', 'password']),
  issue(7, 'Order history pagination skips last page', 'The final page of order history is never returned when the total is an exact multiple of the page size.', ['orders', 'pagination', 'history']),
  issue(8, 'Inventory count goes negative on concurrent checkout', 'Two checkouts for the last item both succeed and stock drops below zero.', ['inventory', 'checkout', 'stock']),
  issue(9, 'Shipping estimate wrong for international addresses', 'Estimates use the origin country, so international orders are quoted domestic rates.', ['shipping', 'address', 'checkout']),
  issue(10, 'Refund webhook handler drops duplicate events', 'Payment provider retries refund events. Duplicates must be ignored, not double counted.', ['webhook', 'refund', 'payments']),
  issue(11, 'Cart merge loses items after guest login', 'Items added as a guest vanish when the user signs in to an existing account.', ['cart', 'guest', 'auth']),
  issue(12, 'Add audit log for admin actions', 'Record who changed prices, refunds and roles, with a read endpoint for support.', ['admin', 'audit']),
  issue(13, 'Product search returns stale results after price update', 'The search index is refreshed hourly, so updated prices show old values.', ['search', 'catalog', 'price']),
  issue(14, 'Tax calculation rounds incorrectly for multi-item carts', 'Rounding happens on the cart total instead of per line, so totals drift by a cent.', ['tax', 'cart']),
  issue(15, 'Health check endpoint times out under load', 'The health endpoint queries the database and exceeds the load balancer timeout.', ['health', 'monitoring']),
];

const [PRIYA, MARCUS, LENA] = AUTHORS as [SeedAuthor, SeedAuthor, SeedAuthor];
const AUTHOR_CYCLE = [PRIYA, MARCUS, LENA, MARCUS, PRIYA, LENA];

const f = (...paths: string[]): SeedFile[] => paths.map((path) => ({ path }));
const appendFile = (path: string): SeedFile[] => [{ path, append: true }];

type Spec = [
  Category,
  number,
  number,
  string,
  SeedFile[],
  { branch?: string; expectedIssue?: number }?,
];

const SPECS: Spec[] = [
  ['linked', 21, 9, '{KEY:15} add basic health check endpoint', f('src/health/check.ts')],
  ['nokey', 20, 10, 'refresh product search index after price update', f('src/catalog/search.ts', 'src/catalog/index-refresh.ts'), { expectedIssue: 13 }],
  ['linked', 20, 14, '{KEY:9} look up shipping rates by postal code', f('src/checkout/shipping.ts')],
  ['noise', 19, 11, 'bump deps', appendFile('docs/dependencies.md')],
  ['linked', 19, 15, '{KEY:6} send password reset email with signed link', f('src/auth/password-reset.ts', 'src/auth/mailer.ts')],
  ['nokey', 18, 9, 'handle expired session in auth middleware redirect', f('src/auth/session.ts', 'src/auth/middleware.ts'), { expectedIssue: 1 }],
  ['lowercase', 17, 10, '{key:8} reserve stock when order is placed', f('src/inventory/stock.ts')],
  ['linked', 17, 16, '{KEY:14} round tax per line item', f('src/cart/tax.ts')],
  ['nokey', 16, 11, 'throttle checkout requests with rate limiting', f('src/checkout/rate-limit.ts', 'src/checkout/handler.ts'), { expectedIssue: 2 }],
  ['transposed', 15, 9, 'SHPO-{NUM:7} paginate order history endpoint', f('src/orders/history.ts')],
  ['linked', 15, 13, '{KEY:10} verify refund webhook signature', f('src/orders/refund-webhook.ts')],
  ['linked', 14, 10, '{KEY:5} bump stripe sdk to v15 types', f('src/checkout/stripe.ts'), { branch: 'feature/stripe-sdk-v15' }],
  ['linked', 14, 11, '{KEY:5} migrate payment intents to v15 api', f('src/checkout/payment-intent.ts', 'src/checkout/stripe.ts'), { branch: 'feature/stripe-sdk-v15' }],
  ['nokey', 13, 12, 'apply discount codes when computing cart total', f('src/cart/total.ts', 'src/cart/discount.ts'), { expectedIssue: 3 }],
  ['lowercase', 12, 9, '{key:11} merge guest cart on sign in', f('src/cart/merge.ts')],
  ['nonexistent', 12, 15, 'SHOP-999 add loyalty points to cart', f('src/cart/loyalty.ts')],
  ['nokey', 11, 10, 'guard inventory count against negative stock on checkout', f('src/inventory/stock.ts', 'src/checkout/handler.ts'), { expectedIssue: 8 }],
  ['linked', 10, 11, '{KEY:4} add export fixture for orders test', f('test/orders/export.test.ts')],
  ['transposed', 10, 16, 'SOHP-{NUM:2} add per-ip counter for rate limits', f('src/checkout/rate-limit.ts')],
  ['nokey', 9, 9, 'extend password reset email link lifetime', f('src/auth/password-reset.ts', 'src/auth/token.ts'), { expectedIssue: 6 }],
  ['noise', 9, 14, 'fix typo in README', appendFile('README.md')],
  ['linked', 8, 10, '{KEY:3} compute discount before tax', f('src/cart/discount.ts'), { branch: 'bugfix/cart-discount' }],
  ['lowercase', 8, 11, '{key:3} cap stacked discount codes', f('src/cart/discount.ts', 'src/cart/total.ts'), { branch: 'bugfix/cart-discount' }],
  ['linked', 7, 10, '{KEY:1} clear session cookie on logout', f('src/auth/session.ts')],
  ['nokey', 7, 15, 'fix orders history pagination off by one on last page', f('src/orders/history.ts'), { expectedIssue: 7 }],
  ['nokey', 6, 11, 'use destination country for international shipping estimate', f('src/checkout/shipping.ts', 'src/checkout/address.ts'), { expectedIssue: 9 }],
  ['linked', 5, 9, '{KEY:13} index product price in search', f('src/catalog/search.ts')],
  ['nokey', 5, 14, 'dedupe duplicate refund webhook events', f('src/orders/refund-webhook.ts', 'src/orders/event-store.ts'), { expectedIssue: 10 }],
  ['linked', 4, 10, '{KEY:2} add rate limit config to checkout', f('src/checkout/rate-limit.ts')],
  ['branch-only', 4, 16, 'add audit log entries for admin actions', f('src/admin/audit-log.ts'), { branch: 'feature/{KEY:12}-audit-log', expectedIssue: 12 }],
  ['nokey', 3, 11, 'keep guest cart items when merging after login', f('src/cart/merge.ts', 'src/cart/guest.ts'), { expectedIssue: 11 }],
  ['lowercase', 3, 15, '{key:6} use shorter token ids in reset links', f('src/auth/token.ts')],
  ['linked', 2, 9, '{KEY:7} return total page count in order history', f('src/orders/history.ts')],
  ['nonexistent', 2, 13, 'SHOP-404 remove legacy coupon table', f('src/cart/coupon-legacy.ts')],
  ['nokey', 1, 10, 'add timeout to health check endpoint under load', f('src/health/check.ts', 'src/health/timeout.ts'), { expectedIssue: 15 }],
  ['transposed', 1, 15, 'HSOP-{NUM:1} clear expired sessions on login', f('src/auth/session.ts')],
  ['linked', 0, 9, '{KEY:12} expose audit log read endpoint', f('src/admin/audit-log.ts')],
  ['nokey', 0, 10, 'stabilize orders export test by fixing clock', f('test/orders/export.test.ts', 'src/orders/export.ts'), { expectedIssue: 4 }],
  ['linked', 0, 11, '{KEY:14} handle zero quantity lines in tax', f('src/cart/tax.ts')],
  ['linked', 0, 12, '{KEY:2} return retry-after header on 429', f('src/checkout/rate-limit.ts')],
];

export const COMMITS: SeedCommit[] = SPECS.map(
  ([category, daysAgo, hour, message, files, extra], i) => ({
    category,
    daysAgo,
    hour,
    message,
    files,
    author: AUTHOR_CYCLE[i % AUTHOR_CYCLE.length] as SeedAuthor,
    ...extra,
  }),
);

export type KeyMap = Record<number, string>;

export function placeholderKeyMap(): KeyMap {
  return Object.fromEntries(ISSUES.map((i) => [i.index, `SHOP-${i.index}`]));
}

const PLACEHOLDER = /\{(KEY|key|NUM):(\d+)\}/g;

export function resolveMessage(template: string, keys: KeyMap): string {
  return template.replace(PLACEHOLDER, (_, kind: string, n: string) => {
    const key = keys[Number(n)];
    if (!key) throw new Error(`No Jira key for issue index ${n}. Run pnpm seed:jira first.`);
    if (kind === 'KEY') return key;
    if (kind === 'key') return key.toLowerCase();
    return key.split('-')[1] ?? n;
  });
}

function camel(name: string): string {
  const parts = name.split(/[^a-zA-Z0-9]+/).filter(Boolean);
  return parts.map((p, i) => (i === 0 ? p : p[0]!.toUpperCase() + p.slice(1))).join('');
}

export function fileContent(path: string, revision: number): string {
  if (!path.endsWith('.ts')) return `\n- update r${revision}\n`;
  const base = path.split('/').pop()!.replace(/\.ts$/, '');
  return `export function ${camel(base)}(input: string): string {\n  return \`${path}:\${input}:r${revision}\`;\n}\n`;
}
