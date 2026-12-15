import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  calendarRange,
  isDateString,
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

  it("pages by week or month", () => {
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
