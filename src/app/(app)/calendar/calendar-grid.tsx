import Link from "next/link";
import { ClipboardCheck, HardHat, Wrench } from "lucide-react";
import { formatTime } from "@/lib/format";
import { INSPECTION_RESULT, PROJECT_STATUS, type InspectionResult, type ProjectStatus } from "@/lib/labels";
import { layoutWeekBars, type CalendarView } from "@/lib/rules/calendar";
import { cn } from "@/lib/utils";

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
  const compact = props.view === "month";
  return (
    <>
      {!compact && <Agenda week={props.weeks[0]} props={props} />}
      <div className={cn("overflow-hidden rounded-lg border", !compact && "hidden md:block")}>
        <div className="grid grid-cols-7 border-b bg-muted/50 text-xs font-medium text-muted-foreground">
          {DAY_NAMES.map((d) => (
            <div key={d} className="px-2 py-1.5">
              {d}
            </div>
          ))}
        </div>
        {props.weeks.map((week) => (
          <WeekRow key={week[0]} week={week} compact={compact} props={props} />
        ))}
      </div>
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
