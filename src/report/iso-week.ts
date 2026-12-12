const DAY_MS = 86_400_000;

function utcMidnight(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

const isoDay = (ms: number): number => new Date(ms).getUTCDay() || 7;

export function weekStart(date: Date): string {
  const midnight = utcMidnight(date);
  return new Date(midnight - (isoDay(midnight) - 1) * DAY_MS).toISOString().slice(0, 10);
}

export function isoWeekKey(date: Date): string {
  const midnight = utcMidnight(date);
  const thursday = midnight + (4 - isoDay(midnight)) * DAY_MS;
  const year = new Date(thursday).getUTCFullYear();
  const week = Math.floor((thursday - Date.UTC(year, 0, 1)) / DAY_MS / 7) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}
