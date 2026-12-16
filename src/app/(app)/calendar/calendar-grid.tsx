import Link from "next/link";
import { ClipboardCheck, HardHat, Wrench } from "lucide-react";
import { formatTime, ohiMinuteOfDay, toOhiDateString } from "@/lib/format";
import { INSPECTION_RESULT, PROJECT_STATUS, type InspectionResult, type ProjectStatus } from "@/lib/labels";
import { dayOfWeek, layoutDayEvents, layoutWeekBars, type CalendarView } from "@/lib/rules/calendar";
import { cn } from "@/lib/utils";
import { TimeGridScroller } from "./time-grid-scroller";

export type CalendarBar = { id: string; start: string; end: string; label: string; href: string; status: ProjectStatus };

export type CalendarItem = {
  id: string;
  kind: "visit" | "inspection";
  /** Cincinnati day it falls on. */
  date: string;
  startsAt: string;
  endsAt: string | null;
  title: string;
  detail: string;
  href: string;
  result?: InspectionResult;
};

export type CalendarData = { bars: CalendarBar[]; items: CalendarItem[] };

type Props = {
  view: CalendarView;
  weeks: string[][];
  /** "YYYY-MM" of the month being shown, to grey out spill-over days. */
  month: string;
  today: string;
  /** Minutes since Cincinnati midnight, for the red "now" line. */
  nowMinute: number;
  data: CalendarData;
  dayHref: (date: string) => string;
};

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_ITEM_LIMIT = 3;
const dayLongFmt = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" });

const itemStyle = (item: CalendarItem) =>
  item.kind === "visit"
    ? "border-l-blue-700 bg-blue-50 dark:bg-blue-950/40"
    : item.result === "passed"
      ? "border-l-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
      : item.result === "failed"
        ? "border-l-red-600 bg-red-50 dark:bg-red-950/40"
        : "border-l-amber-500 bg-amber-50 dark:bg-amber-950/40";

const timeLabel = (item: CalendarItem) =>
  item.endsAt ? `${formatTime(item.startsAt)}–${formatTime(item.endsAt)}` : formatTime(item.startsAt);

function ItemIcon({ item, className }: { item: CalendarItem; className?: string }) {
  const Icon = item.kind === "visit" ? Wrench : ClipboardCheck;
  return <Icon className={cn("size-3.5 shrink-0", className)} />;
}

function ItemCard({ item }: { item: CalendarItem }) {
  return (
    <Link
      href={item.href}
      className={cn("flex flex-col gap-0.5 rounded-md border-l-4 px-2 py-1.5 text-xs hover:brightness-95", itemStyle(item))}
    >
      <span className="flex items-center gap-1 font-semibold">
        <ItemIcon item={item} />
        {timeLabel(item)}
        {item.result && item.result !== "scheduled" && (
          <span className="ml-auto font-normal">{INSPECTION_RESULT[item.result].label}</span>
        )}
      </span>
      <span className="line-clamp-2 font-medium">{item.title}</span>
      {item.detail && <span className="line-clamp-2 text-muted-foreground">{item.detail}</span>}
    </Link>
  );
}

function ItemChip({ item }: { item: CalendarItem }) {
  return (
    <Link
      href={item.href}
      title={`${timeLabel(item)} ${item.title}${item.detail ? ` · ${item.detail}` : ""}`}
      className={cn("flex items-center gap-1 truncate rounded-sm border-l-2 px-1 text-[11px] leading-5 hover:brightness-95", itemStyle(item))}
    >
      <span className="shrink-0 font-semibold">{formatTime(item.startsAt).replace(":00", "").replace(" ", "").toLowerCase()}</span>
      <span className="truncate">{item.title}</span>
    </Link>
  );
}

function WeekRow({ week, compact, props }: { week: string[]; compact: boolean; props: Props }) {
  const { data, today, month, dayHref } = props;
  const bars = layoutWeekBars(week, data.bars);
  const lanes = bars.reduce((max, b) => Math.max(max, b.lane + 1), 0);
  const itemsRow = lanes + 2;

  return (
    <div
      className="grid grid-cols-7 border-b last:border-b-0"
      style={{ gridTemplateRows: `auto repeat(${lanes}, auto) 1fr` }}
    >
      {/* Day backgrounds and dividers, the full height of the row. */}
      {week.map((day, i) => (
        <div
          key={`bg-${day}`}
          className={cn(
            "border-r last:border-r-0",
            day === today && "bg-blue-50/60 dark:bg-blue-950/20",
            compact && !day.startsWith(month) && "bg-muted/40",
          )}
          style={{ gridColumn: i + 1, gridRow: "1 / -1" }}
        />
      ))}

      {/* Day numbers. */}
      {week.map((day, i) => (
        <div key={`n-${day}`} className="relative px-1.5 pt-1" style={{ gridColumn: i + 1, gridRow: 1 }}>
          <Link
            href={dayHref(day)}
            className={cn(
              "inline-flex size-6 items-center justify-center rounded-full text-xs hover:bg-accent",
              day === today && "bg-blue-700 font-semibold text-white hover:bg-blue-800",
              compact && !day.startsWith(month) && day !== today && "text-muted-foreground",
            )}
            aria-label={`Week of ${day}`}
          >
            {Number(day.slice(8))}
          </Link>
        </div>
      ))}

      {/* Projects: one bar per project, across the days it runs. */}
      {bars.map((b) => (
        <Link
          key={b.item.id}
          href={b.item.href}
          title={b.item.label}
          className={cn(
            "relative mx-0.5 mt-0.5 flex items-center gap-1 truncate px-1.5 text-[11px] leading-5 font-medium hover:brightness-110",
            PROJECT_STATUS[b.item.status].className,
            b.continuesBefore ? "ml-0 rounded-l-none" : "rounded-l-md",
            b.continuesAfter ? "mr-0 rounded-r-none" : "rounded-r-md",
          )}
          style={{ gridColumn: `${b.column + 1} / span ${b.length}`, gridRow: b.lane + 2 }}
        >
          <HardHat className="size-3 shrink-0" />
          <span className="truncate">{b.item.label}</span>
        </Link>
      ))}

      {/* Visits and inspections. */}
      {week.map((day, i) => {
        const items = data.items.filter((it) => it.date === day);
        const shown = compact ? items.slice(0, MONTH_ITEM_LIMIT) : items;
        return (
          <div
            key={`i-${day}`}
            className={cn("relative flex min-w-0 flex-col gap-1 p-1", compact ? "min-h-16" : "min-h-48")}
            style={{ gridColumn: i + 1, gridRow: itemsRow }}
          >
            {shown.map((it) => (compact ? <ItemChip key={it.id} item={it} /> : <ItemCard key={it.id} item={it} />))}
            {items.length > shown.length && (
              <Link href={dayHref(day)} className="px-1 text-[11px] text-muted-foreground hover:underline">
                +{items.length - shown.length} more
              </Link>
            )}
          </div>
        );
      })}
    </div>
  );
}

// Hour grid (day and week views) ------------------------------------------------------------

const HOUR_PX = 48;
const DAY_MIN = 24 * 60;
/** Shortest an event draws, so a quick visit or an inspection (no end time) stays readable. */
const MIN_EVENT_MIN = 30;
/** Where the grid opens unless something is scheduled earlier. */
const WORKDAY_START_HOUR = 6;

const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;

/** An item's span within its day, in minutes from midnight. Visits past midnight stop at midnight. */
function itemSpan(item: CalendarItem) {
  const startMin = ohiMinuteOfDay(item.startsAt);
  let endMin = startMin + MIN_EVENT_MIN;
  if (item.endsAt) endMin = toOhiDateString(item.endsAt) === item.date ? ohiMinuteOfDay(item.endsAt) : DAY_MIN;
  return { id: item.id, item, startMin, endMin: Math.min(DAY_MIN, Math.max(endMin, startMin + MIN_EVENT_MIN)) };
}

function TimedEvent({ item, style }: { item: CalendarItem; style: React.CSSProperties }) {
  return (
    <Link
      href={item.href}
      title={`${timeLabel(item)} ${item.title}${item.detail ? ` · ${item.detail}` : ""}`}
      className={cn(
        "absolute z-[1] flex flex-col overflow-hidden rounded-sm border border-l-4 border-background px-1.5 py-0.5 text-[11px] leading-tight shadow-xs hover:z-10 hover:brightness-95",
        itemStyle(item),
      )}
      style={style}
    >
      <span className="flex items-center gap-1 font-semibold">
        <ItemIcon item={item} className="size-3" />
        <span className="truncate">{item.title}</span>
      </span>
      <span className="truncate">
        {timeLabel(item)}
        {item.result && item.result !== "scheduled" && ` · ${INSPECTION_RESULT[item.result].label}`}
      </span>
      {item.detail && <span className="truncate text-muted-foreground">{item.detail}</span>}
    </Link>
  );
}

function TimeGrid({ days, props }: { days: string[]; props: Props }) {
  const { data, today, nowMinute, dayHref } = props;
  const columns = `3.5rem repeat(${days.length}, minmax(0, 1fr))`;
  const bars = layoutWeekBars(days, data.bars);
  const lanes = bars.reduce((max, b) => Math.max(max, b.lane + 1), 0);
  const byDay = days.map((day) => layoutDayEvents(data.items.filter((it) => it.date === day).map(itemSpan)));
  const earliest = Math.min(WORKDAY_START_HOUR * 60, ...byDay.flat().map((p) => p.item.startMin));
  const single = days.length === 1;

  return (
    <TimeGridScroller
      scrollTo={Math.floor(earliest / 60) * HOUR_PX}
      className={cn(
        "max-h-[calc(100dvh-13rem)] min-h-96 overflow-y-auto rounded-lg border",
        !single && "hidden md:block",
      )}
    >
      {/* Day headings and the all-day row stay put while the hours scroll. */}
      <div className="sticky top-0 z-20 border-b bg-background">
        <div className="grid border-b" style={{ gridTemplateColumns: columns }}>
          <div />
          {days.map((day) => (
            <Link
              key={day}
              href={dayHref(day)}
              className="flex items-center gap-1.5 border-l px-2 py-1.5 hover:bg-accent"
              aria-label={`Day view, ${day}`}
            >
              <span className={cn("text-xs text-muted-foreground", day === today && "font-semibold text-blue-700")}>
                {DAY_NAMES[dayOfWeek(day)]}
              </span>
              <span
                className={cn(
                  "inline-flex size-7 items-center justify-center rounded-full text-base",
                  day === today && "bg-blue-700 font-semibold text-white",
                )}
              >
                {Number(day.slice(8))}
              </span>
            </Link>
          ))}
        </div>
        <div className="grid min-h-7" style={{ gridTemplateColumns: columns, gridTemplateRows: `repeat(${Math.max(lanes, 1)}, auto)` }}>
          <div
            className="pt-1 pr-1.5 text-right text-[10px] text-muted-foreground"
            style={{ gridColumn: 1, gridRow: "1 / -1" }}
          >
            All day
          </div>
          {days.map((day, i) => (
            <div
              key={day}
              className={cn("border-l", day === today && "bg-blue-50/60 dark:bg-blue-950/20")}
              style={{ gridColumn: i + 2, gridRow: "1 / -1" }}
            />
          ))}
          {bars.map((b) => (
            <Link
              key={b.item.id}
              href={b.item.href}
              title={b.item.label}
              className={cn(
                "relative mx-0.5 my-0.5 flex items-center gap-1 truncate px-1.5 text-[11px] leading-5 font-medium hover:brightness-110",
                PROJECT_STATUS[b.item.status].className,
                b.continuesBefore ? "ml-0 rounded-l-none" : "rounded-l-md",
                b.continuesAfter ? "mr-0 rounded-r-none" : "rounded-r-md",
              )}
              style={{ gridColumn: `${b.column + 2} / span ${b.length}`, gridRow: b.lane + 1 }}
            >
              <HardHat className="size-3 shrink-0" />
              <span className="truncate">{b.item.label}</span>
            </Link>
          ))}
        </div>
      </div>

      {/* The hours. */}
      <div className="grid" style={{ gridTemplateColumns: columns, height: 24 * HOUR_PX }}>
        <div className="relative">
          {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
            <span
              key={h}
              className="absolute right-1.5 -translate-y-1/2 text-[10px] whitespace-nowrap text-muted-foreground"
              style={{ top: h * HOUR_PX }}
            >
              {hourLabel(h)}
            </span>
          ))}
        </div>
        {days.map((day, i) => (
          <div
            key={day}
            className={cn("relative border-l", day === today && "bg-blue-50/60 dark:bg-blue-950/20")}
            style={{
              // A solid line each hour and a faint one each half hour.
              backgroundImage: `linear-gradient(to bottom, var(--border) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in oklab, var(--border) 45%, transparent) 1px, transparent 1px)`,
              backgroundSize: `100% ${HOUR_PX}px, 100% ${HOUR_PX}px`,
              backgroundPosition: `0 0, 0 ${HOUR_PX / 2}px`,
            }}
          >
            {byDay[i].map(({ item: span, column, columns: cols }) => (
              <TimedEvent
                key={span.id}
                item={span.item}
                style={{
                  top: (span.startMin / 60) * HOUR_PX,
                  height: ((span.endMin - span.startMin) / 60) * HOUR_PX,
                  left: `calc(${(column / cols) * 100}% + 1px)`,
                  width: `calc(${100 / cols}% - 4px)`,
                }}
              />
            ))}
            {day === today && (
              <div
                className="pointer-events-none absolute inset-x-0 z-[5] border-t-2 border-red-600"
                style={{ top: (nowMinute / 60) * HOUR_PX }}
                aria-label="Now"
              >
                <span className="absolute -top-[5px] -left-[5px] size-2 rounded-full bg-red-600" />
              </div>
            )}
          </div>
        ))}
      </div>
    </TimeGridScroller>
  );
}

/** Phones, week view: one day after another instead of 7 narrow columns. */
function Agenda({ week, props }: { week: string[]; props: Props }) {
  const { data, today } = props;
  return (
    <div className="flex flex-col gap-4 md:hidden">
      {week.map((day) => {
        const projects = data.bars.filter((b) => b.start <= day && b.end >= day);
        const items = data.items.filter((it) => it.date === day);
        return (
          <section key={day}>
            <h3 className={cn("mb-1.5 text-sm font-semibold", day === today && "text-blue-700")}>
              {dayLongFmt.format(new Date(`${day}T00:00:00Z`))}
              {day === today && " · Today"}
            </h3>
            <div className="flex flex-col gap-1.5">
              {projects.length === 0 && items.length === 0 && (
                <p className="text-sm text-muted-foreground">Nothing scheduled.</p>
              )}
              {projects.map((p) => (
                <Link
                  key={p.id}
                  href={p.href}
                  className={cn("flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium", PROJECT_STATUS[p.status].className)}
                >
                  <HardHat className="size-3.5 shrink-0" />
                  <span className="truncate">{p.label}</span>
                </Link>
              ))}
              {items.map((it) => (
                <ItemCard key={it.id} item={it} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function CalendarGrid(props: Props) {
  if (props.view === "month") {
    return (
      <>
        <div className="overflow-hidden rounded-lg border">
          <div className="grid grid-cols-7 border-b bg-muted/50 text-xs font-medium text-muted-foreground">
            {DAY_NAMES.map((d) => (
              <div key={d} className="px-2 py-1.5">
                {d}
              </div>
            ))}
          </div>
          {props.weeks.map((week) => (
            <WeekRow key={week[0]} week={week} compact props={props} />
          ))}
        </div>
        <Legend />
      </>
    );
  }
  return (
    <>
      {props.view === "week" && <Agenda week={props.weeks[0]} props={props} />}
      <TimeGrid days={props.weeks[0]} props={props} />
      <Legend />
    </>
  );
}

function Legend() {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span className="flex items-center gap-1">
        <HardHat className="size-3.5" /> Projects, colored by status
      </span>
      <span className="flex items-center gap-1">
        <span className="h-3 w-4 border-l-[3px] border-l-blue-700 bg-blue-100" /> Service visit
      </span>
      <span className="flex items-center gap-1">
        <span className="h-3 w-4 border-l-[3px] border-l-amber-500 bg-amber-100" /> Inspection
      </span>
    </div>
  );
}
