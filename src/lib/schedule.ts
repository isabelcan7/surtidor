const DAYS = "LMXJVSD";
const WEEKDAY_INDEX: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

export type Interval = [number, number];
export type WeekSchedule = Interval[][];

function toMinutes(h: string, m: string): number | null {
  const hours = Number(h);
  const minutes = Number(m);
  if (hours > 24 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function parseIntervals(body: string): Interval[] | null {
  if (/^24\s*H$/i.test(body)) return [[0, 1440]];
  const intervals: Interval[] = [];
  for (const chunk of body.split(/\s+y\s+/)) {
    const m = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/.exec(chunk.trim());
    if (!m) return null;
    const start = toMinutes(m[1], m[2]);
    let end = toMinutes(m[3], m[4]);
    if (start === null || end === null) return null;
    if (end === 23 * 60 + 59) end = 1440;
    if (start === end) return null;
    intervals.push([start, end]);
  }
  return intervals;
}

export function parseSchedule(text: string): WeekSchedule | null {
  if (!text?.trim()) return null;
  const week: WeekSchedule = Array.from({ length: 7 }, () => []);
  for (const part of text.split(";")) {
    const m = /^\s*([LMXJVSD])(?:\s*-\s*([LMXJVSD]))?\s*:\s*(.+?)\s*$/.exec(part);
    if (!m) return null;
    const from = DAYS.indexOf(m[1]);
    const to = m[2] ? DAYS.indexOf(m[2]) : from;
    const intervals = parseIntervals(m[3]);
    if (!intervals) return null;
    for (let i = 0; i <= (to - from + 7) % 7; i++) week[(from + i) % 7].push(...intervals);
  }
  return week;
}

export function stationTimeZone(provinceId: string): string {
  return provinceId === "35" || provinceId === "38" ? "Atlantic/Canary" : "Europe/Madrid";
}

function localDayAndMinutes(date: Date, timeZone: string): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { day: WEEKDAY_INDEX[get("weekday")], minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

export function isOpenAt(week: WeekSchedule, date: Date, timeZone: string): boolean {
  const { day, minutes } = localDayAndMinutes(date, timeZone);
  const today = week[day].some(([s, e]) => (e > s ? minutes >= s && minutes < e : minutes >= s));
  if (today) return true;
  return week[(day + 6) % 7].some(([s, e]) => e < s && minutes < e);
}

export function openStatus(schedule: string, provinceId: string, date: Date): "open" | "closed" | "unknown" {
  const week = parseSchedule(schedule);
  if (!week) return "unknown";
  return isOpenAt(week, date, stationTimeZone(provinceId)) ? "open" : "closed";
}
