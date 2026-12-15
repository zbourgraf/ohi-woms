/**
 * Calendar date math and layout. Dates are Cincinnati calendar days as "YYYY-MM-DD"
 * strings, so nothing here depends on the server's time zone. Weeks start on Sunday.
 */

export type CalendarView = "week" | "month";

const DAY_MS = 86_400_000;

function toUtc(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isDateString(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return fromUtc(toUtc(value)) === value; // rejects 2026-02-30
}

export function addDays(date: string, days: number): string {
  return fromUtc(toUtc(date) + days * DAY_MS);
}

/** 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(date: string): number {
  return new Date(toUtc(date)).getUTCDay();
}

/** Whole days from a to b (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS);
}

export function startOfWeek(date: string): string {
  return addDays(date, -dayOfWeek(date));
}

export function startOfMonth(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** The first of the month `months` away from the given date's month. */
export function addMonths(date: string, months: number): string {
  const [y, m] = date.split("-").map(Number);
  return fromUtc(Date.UTC(y, m - 1 + months, 1));
}

export type CalendarRange = {
  /** First day shown. */
  start: string;
  /** Day after the last day shown. */
  end: string;
  /** Rows of 7 days, Sunday first. */
  weeks: string[][];
};

/** The days a week or month view shows. A month shows whole weeks, so it spills into its neighbors. */
export function calendarRange(view: CalendarView, anchor: string): CalendarRange {
  const start = view === "week" ? startOfWeek(anchor) : startOfWeek(startOfMonth(anchor));
  const end = view === "week" ? addDays(start, 7) : addDays(startOfWeek(addDays(addMonths(anchor, 1), -1)), 7);
  const weeks: string[][] = [];
  for (let day = start; day < end; day = addDays(day, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(day, i)));
  }
  return { start, end, weeks };
}

/** The anchor date for the previous (-1) or next (+1) page. */
export function shiftAnchor(view: CalendarView, anchor: string, direction: -1 | 1): string {
  return view === "week" ? addDays(anchor, 7 * direction) : addMonths(anchor, direction);
}

// Multi-day bars -------------------------------------------------------------------------

export type Span = { id: string; start: string; end: string };

export type PlacedBar<T extends Span> = {
  item: T;
  /** Column 0–6 the bar starts in, within this week. */
  column: number;
  /** How many days it covers within this week. */
  length: number;
  /** Row within the week, so overlapping bars stack instead of colliding. */
  lane: number;
  /** The bar started before this week / carries on after it. */
  continuesBefore: boolean;
  continuesAfter: boolean;
};

/**
 * Places all-day bars (start and end inclusive) on one week row. Earlier starts get the top
 * lanes, then longer bars, and each bar takes the first lane it fits in.
 */
export function layoutWeekBars<T extends Span>(week: string[], items: T[]): PlacedBar<T>[] {
  const first = week[0];
  const last = week[week.length - 1];
  const visible = items
    .filter((item) => item.start <= last && item.end >= first)
    .sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end) || a.id.localeCompare(b.id));

  const laneEnds: number[] = []; // last column used in each lane
  return visible.map((item) => {
    const column = Math.max(0, daysBetween(first, item.start));
    const lastColumn = Math.min(week.length - 1, daysBetween(first, item.end));
    let lane = laneEnds.findIndex((end) => end < column);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = lastColumn;
    return {
      item,
      column,
      length: lastColumn - column + 1,
      lane,
      continuesBefore: item.start < first,
      continuesAfter: item.end > last,
    };
  });
}
