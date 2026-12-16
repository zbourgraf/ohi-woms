import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  calendarRange,
  isCalendarView,
  isDateString,
  layoutDayEvents,
  layoutWeekBars,
  shiftAnchor,
  startOfWeek,
} from "./calendar";

describe("date math", () => {
  it("adds days across months, years and DST changes", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-08", 1)).toBe("2026-03-09"); // spring forward
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("starts weeks on Sunday", () => {
    expect(startOfWeek("2026-12-14")).toBe("2026-12-13"); // Monday → Sunday
    expect(startOfWeek("2026-12-13")).toBe("2026-12-13");
    expect(startOfWeek("2026-01-01")).toBe("2025-12-28");
  });

  it("moves by whole months from the 1st", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-01");
    expect(addMonths("2026-12-14", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-01");
  });

  it("only accepts real dates", () => {
    expect(isDateString("2026-12-14")).toBe(true);
    expect(isDateString("2026-02-30")).toBe(false);
    expect(isDateString("12/14/26")).toBe(false);
    expect(isDateString(undefined)).toBe(false);
  });
});

describe("calendarRange", () => {
  it("shows one Sunday–Saturday week", () => {
    const r = calendarRange("week", "2026-12-17");
    expect(r.start).toBe("2026-12-13");
    expect(r.end).toBe("2026-12-20");
    expect(r.weeks).toHaveLength(1);
    expect(r.weeks[0]).toHaveLength(7);
  });

  it("shows whole weeks covering the month", () => {
    const r = calendarRange("month", "2026-12-14");
    expect(r.start).toBe("2026-11-29");
    expect(r.end).toBe("2027-01-03");
    expect(r.weeks).toHaveLength(5);
    expect(r.weeks.at(-1)!.at(-1)).toBe("2027-01-02");
  });

  it("handles a month that ends on Saturday", () => {
    const r = calendarRange("month", "2027-07-04"); // July 31, 2027 is a Saturday
    expect(r.end).toBe("2027-08-01");
  });

  it("shows a single day", () => {
    const r = calendarRange("day", "2026-12-31");
    expect(r).toEqual({ start: "2026-12-31", end: "2027-01-01", weeks: [["2026-12-31"]] });
  });

  it("only accepts known views", () => {
    expect(isCalendarView("day")).toBe(true);
    expect(isCalendarView("year")).toBe(false);
    expect(isCalendarView(undefined)).toBe(false);
  });

  it("pages by day, week or month", () => {
    expect(shiftAnchor("day", "2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftAnchor("week", "2026-12-14", 1)).toBe("2026-12-21");
    expect(shiftAnchor("month", "2026-12-14", -1)).toBe("2026-11-01");
  });
});

describe("layoutWeekBars", () => {
  const week = calendarRange("week", "2026-12-14").weeks[0]; // Dec 13–19

  it("clips bars to the week and marks where they continue", () => {
    const [bar] = layoutWeekBars(week, [{ id: "a", start: "2026-12-01", end: "2026-12-15" }]);
    expect(bar).toMatchObject({ column: 0, length: 3, lane: 0, continuesBefore: true, continuesAfter: false });

    const [late] = layoutWeekBars(week, [{ id: "b", start: "2026-12-18", end: "2027-01-10" }]);
    expect(late).toMatchObject({ column: 5, length: 2, continuesBefore: false, continuesAfter: true });
  });

  it("stacks overlapping bars and reuses free lanes", () => {
    const bars = layoutWeekBars(week, [
      { id: "c", start: "2026-12-17", end: "2026-12-19" },
      { id: "a", start: "2026-12-13", end: "2026-12-15" },
      { id: "b", start: "2026-12-14", end: "2026-12-18" },
    ]);
    const lane = Object.fromEntries(bars.map((b) => [b.item.id, b.lane]));
    expect(lane).toEqual({ a: 0, b: 1, c: 0 });
  });

  it("leaves out bars outside the week", () => {
    expect(layoutWeekBars(week, [{ id: "x", start: "2026-12-20", end: "2026-12-25" }])).toEqual([]);
  });
});

describe("layoutDayEvents", () => {
  const ev = (id: string, start: number, end: number) => ({ id, startMin: start * 60, endMin: end * 60 });
  const byId = <T extends { item: { id: string } }>(placed: T[]) =>
    Object.fromEntries(placed.map((p) => [p.item.id, p]));

  it("gives a lone event the full width", () => {
    expect(layoutDayEvents([ev("a", 8, 10)])).toMatchObject([{ column: 0, columns: 1 }]);
  });

  it("puts overlapping events side by side", () => {
    const p = byId(layoutDayEvents([ev("b", 9, 11), ev("a", 8, 10)]));
    expect(p.a).toMatchObject({ column: 0, columns: 2 });
    expect(p.b).toMatchObject({ column: 1, columns: 2 });
  });

  it("treats back-to-back events as separate", () => {
    const p = byId(layoutDayEvents([ev("a", 8, 10), ev("b", 10, 12)]));
    expect(p.a).toMatchObject({ column: 0, columns: 1 });
    expect(p.b).toMatchObject({ column: 0, columns: 1 });
  });

  it("reuses a freed column within a group", () => {
    // a spans the morning; b then c follow each other beside it.
    const p = byId(layoutDayEvents([ev("a", 8, 12), ev("b", 8, 9), ev("c", 10, 11)]));
    expect(p.a).toMatchObject({ column: 0, columns: 2 });
    expect(p.b).toMatchObject({ column: 1, columns: 2 });
    expect(p.c).toMatchObject({ column: 1, columns: 2 });
  });
});
