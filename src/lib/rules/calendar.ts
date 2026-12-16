/**
 * Calendar date math and layout. Dates are Cincinnati calendar days as "YYYY-MM-DD"
 * strings, so nothing here depends on the server's time zone. Weeks start on Sunday.
 */

export type CalendarView = "day" | "week" | "month";

export const CALENDAR_VIEWS: CalendarView[] = ["day", "week", "month"];

export function isCalendarView(value: unknown): value is CalendarView {
  return typeof value === "string" && (CALENDAR_VIEWS as string[]).includes(value);
}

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

/**
 * The days a view shows. A day view is one row of one day; a month shows whole weeks, so it
 * spills into its neighbors.
 */
export function calendarRange(view: CalendarView, anchor: string): CalendarRange {
  if (view === "day") return { start: anchor, end: addDays(anchor, 1), weeks: [[anchor]] };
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
  if (view === "day") return addDays(anchor, direction);
  return view === "week" ? addDays(anchor, 7 * direction) : addMonths(anchor, direction);
}

// Timed events in the hour grid ----------------------------------------------------------

export type TimedSpan = { id: string; startMin: number; endMin: number };

export type PlacedEvent<T extends TimedSpan> = {
  item: T;
  /** Side-by-side column within its group of overlapping events. */
  column: number;
  /** How many columns that group needs. */
  columns: number;
};

/**
 * Lays out one day's timed events (minutes from midnight) so overlapping ones sit side by side,
 * like Outlook: each group of events that overlap one another shares the day's width, and each
 * event takes the first column that's free when it starts. Back-to-back events don't overlap.
 */
export function layoutDayEvents<T extends TimedSpan>(items: T[]): PlacedEvent<T>[] {
  const sorted = [...items].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin || a.id.localeCompare(b.id));
  const placed: PlacedEvent<T>[] = [];
  let group: PlacedEvent<T>[] = [];
  let colEnds: number[] = [];
  let groupEnd = -1;

  const closeGroup = () => {
    for (const p of group) p.columns = colEnds.length;
    group = [];
    colEnds = [];
  };

  for (const item of sorted) {
    if (item.startMin >= groupEnd) closeGroup();
    let column = colEnds.findIndex((end) => end <= item.startMin);
    if (column === -1) column = colEnds.length;
    colEnds[column] = item.endMin;
    groupEnd = Math.max(groupEnd, item.endMin);
    const p = { item, column, columns: 1 };
    group.push(p);
    placed.push(p);
  }
  closeGroup();
  return placed;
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
