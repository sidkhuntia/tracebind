import type { RankCandidate } from '../../../src/ranking/heuristic';

export const NOW = new Date('2026-12-10T12:00:00.000Z');

function issue(
  n: number,
  summary: string,
  labels: string[],
  components: string[],
  daysAgo: number,
  issueType = 'Task',
): RankCandidate {
  const updated = new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString();
  return { key: `SHOP-${n}`, summary, labels, components, issueType, updated };
}

export const ISSUES: RankCandidate[] = [
  issue(1, 'Checkout fails when cart contains out-of-stock item', ['checkout', 'inventory'], ['Cart'], 2, 'Bug'),
  issue(2, 'Retry failed Stripe webhook events', ['payments', 'stripe'], ['Payments'], 4),
  issue(3, 'Session cookie expires too early after login redirect', ['auth', 'session'], ['Auth'], 3, 'Bug'),
  issue(4, 'Product search returns duplicate results for variants', ['search'], ['Catalog'], 6, 'Bug'),
  issue(5, 'Rate limit the public orders API', ['security', 'api'], ['Gateway'], 5),
  issue(6, 'Order confirmation email shows wrong currency', ['email', 'i18n'], ['Notifications'], 8, 'Bug'),
  issue(7, 'Paginate product listing endpoint', ['api', 'performance'], ['Catalog'], 9, 'Story'),
  issue(8, 'Apply discount codes to shipping costs', ['pricing', 'discounts'], ['Cart'], 12, 'Story'),
  issue(9, 'Refund endpoint returns 500 for partial refunds', ['payments', 'refunds'], ['Payments'], 1, 'Bug'),
  issue(10, 'Add database index for orders by customer', ['database', 'performance'], ['Orders'], 14),
  issue(11, 'Admin audit log for inventory changes', ['audit', 'inventory'], ['Admin'], 20, 'Story'),
  issue(12, 'Upgrade Node runtime and dependencies', ['maintenance'], ['Infra'], 25, 'Task'),
  issue(13, 'Wishlist items disappear after logout', ['wishlist', 'session'], ['Accounts'], 7, 'Bug'),
  issue(14, 'Tax calculation wrong for EU orders', ['tax', 'pricing'], ['Checkout'], 10, 'Bug'),
  issue(15, 'Image upload rejects large product photos', ['media', 'uploads'], ['Catalog'], 11, 'Bug'),
];

export interface FixtureCommit {
  message: string;
  files: string[];
  expected: string;
}

export const NOKEY_COMMITS: FixtureCommit[] = [
  {
    message: 'Handle out of stock items during checkout\n\nValidate stock for every cart line before creating the order.',
    files: ['src/checkout/validateCart.ts', 'src/inventory/stock.ts'],
    expected: 'SHOP-1',
  },
  {
    message: 'Retry failed stripe webhook deliveries with backoff',
    files: ['src/payments/stripeWebhook.ts', 'src/payments/retry.ts'],
    expected: 'SHOP-2',
  },
  {
    message: 'Keep session cookie alive across login redirect',
    files: ['src/auth/session.ts', 'src/auth/redirect.ts'],
    expected: 'SHOP-3',
  },
  {
    message: 'Deduplicate variants in product search results',
    files: ['src/catalog/search.ts', 'test/catalog/search.test.ts'],
    expected: 'SHOP-4',
  },
  {
    message: 'Throttle requests to the orders api per client',
    files: ['src/gateway/rateLimit.ts', 'src/orders/routes.ts'],
    expected: 'SHOP-5',
  },
  {
    message: 'Format order confirmation totals in the customer currency',
    files: ['src/notifications/emailTemplates/orderConfirmation.ts'],
    expected: 'SHOP-6',
  },
  {
    message: 'Add cursor pages to the product listing endpoint',
    files: ['src/catalog/listProducts.ts'],
    expected: 'SHOP-7',
  },
  {
    message: 'Let discount codes reduce shipping cost',
    files: ['src/cart/discounts.ts', 'src/cart/shipping.ts'],
    expected: 'SHOP-8',
  },
  {
    message: 'Handle edge case in handler',
    files: ['src/payments/refunds.ts', 'test/payments/refunds.test.ts'],
    expected: 'SHOP-9',
  },
  {
    message: 'Speed up customer order lookups with a new index',
    files: ['migrations/0012_orders_customer_idx.sql'],
    expected: 'SHOP-10',
  },
  {
    message: 'Record who changed stock levels in the audit trail',
    files: ['src/admin/auditLog.ts', 'src/inventory/stock.ts'],
    expected: 'SHOP-11',
  },
  {
    message: 'Show prices with correct VAT for EU checkout',
    files: ['src/tax/vat.ts', 'src/tax/rates.json'],
    expected: 'SHOP-14',
  },
];
