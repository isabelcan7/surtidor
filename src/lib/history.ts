export type HistoryPoint = { date: string; prices: Record<string, number> };

export type TrendPoint = { date: string; price: number };

const madridDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" });

export const isoDayInMadrid = (iso: string) => madridDay.format(new Date(iso));

export function fuelSeries(points: HistoryPoint[], fuelId: string, current?: TrendPoint): TrendPoint[] {
  const series = points
    .filter((p) => p.prices[fuelId] !== undefined && (!current || p.date < current.date))
    .map((p) => ({ date: p.date, price: p.prices[fuelId] }));
  if (current) series.push(current);
  return series;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function weekComparison(series: TrendPoint[]): { average: number; diff: number; days: number } | null {
  const last = series.at(-1);
  if (!last) return null;
  const from = new Date(Date.parse(`${last.date}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
  const previous = series.slice(0, -1).filter((p) => p.date >= from);
  if (previous.length < 2) return null;
  const average = round3(previous.reduce((sum, p) => sum + p.price, 0) / previous.length);
  return { average, diff: round3(last.price - average), days: previous.length };
}

export const UNCHANGED_WARNING_DAYS = 7;

const samePrices = (a: Record<string, number>, b: Record<string, number>) => {
  const keys = Object.keys(a);
  return keys.length > 0 && keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
};

export function unchangedDays(current: Record<string, number>, points: HistoryPoint[], today: string): number {
  let since = today;
  for (let i = points.length - 1; i >= 0; i--) {
    if (points[i].date > today) continue;
    if (!samePrices(current, points[i].prices)) break;
    since = points[i].date;
  }
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${since}T00:00:00Z`)) / 86_400_000);
}
