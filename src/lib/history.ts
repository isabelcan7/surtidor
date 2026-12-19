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
