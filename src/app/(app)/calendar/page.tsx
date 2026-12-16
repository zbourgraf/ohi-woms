import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/page/page-header";
import { buttonVariants } from "@/components/ui/button";
import { isStaff, requireRole } from "@/lib/auth";
import { ohiLocalToIso, ohiMinuteOfDay, ohiToday, toOhiDateString } from "@/lib/format";
import {
  CALENDAR_VIEWS,
  calendarRange,
  isCalendarView,
  isDateString,
  shiftAnchor,
  type CalendarView,
} from "@/lib/rules/calendar";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { CalendarGrid, type CalendarData } from "./calendar-grid";
import { TechFilter } from "./tech-filter";

export const metadata: Metadata = { title: "Calendar" };

const monthFmt = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const shortFmt = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const dayFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});
const utc = (date: string) => new Date(`${date}T00:00:00Z`);

function calendarHref(view: CalendarView, date: string, tech: string, defaultTech: string) {
  const params = new URLSearchParams();
  if (view !== "week") params.set("view", view);
  params.set("date", date);
  if (tech !== defaultTech) params.set("tech", tech);
  return `/calendar?${params}`;
}

/**
 * Projects as all-day bars, service visits and inspections as timed items. Day and week show
 * an hour grid like Outlook; month shows a grid of days.
 */
export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const user = await requireRole("admin", "office", "field");
  const sp = await searchParams;
  const now = new Date();
  const today = ohiToday(now);
  const view: CalendarView = isCalendarView(sp.view) ? sp.view : "week";
  const anchor = isDateString(sp.date) ? sp.date : today;
  // Field users start on their own schedule; the office starts on everyone's.
  const defaultTech = isStaff(user.role) ? "all" : user.id;
  const tech = typeof sp.tech === "string" && sp.tech ? sp.tech : defaultTech;

  const range = calendarRange(view, anchor);
  const lastDay = range.weeks.at(-1)!.at(-1)!;
  const rangeStartIso = ohiLocalToIso(range.start, "00:00");
  const rangeEndIso = ohiLocalToIso(range.end, "00:00");

  const supabase = await createClient();
  // RLS limits field users to the jobs and projects they're on.
  const [visitsRes, projectsRes, inspectionsRes, peopleRes] = await Promise.all([
    supabase
      .from("visits")
      .select(
        `id, starts_at, ends_at, lead_tech_id,
         lead:profiles!visits_lead_tech_id_fkey(full_name),
         visit_helpers(user_id),
         service_call:service_calls(id, job_number, issue_description, site:sites(name, address_line1, city))`,
      )
      .lt("starts_at", rangeEndIso)
      .gte("ends_at", rangeStartIso)
      .order("starts_at"),
    supabase
      .from("projects")
      .select("id, project_number, name, status, start_date, end_date, foreman_id, project_crew(user_id)")
      .not("start_date", "is", null)
      .lte("start_date", lastDay)
      // Projects with no end date show on their start date only.
      .or(`end_date.gte.${range.start},and(end_date.is.null,start_date.gte.${range.start})`),
    supabase
      .from("inspections")
      .select("id, name, scheduled_at, result, project:projects(id, project_number, name, foreman_id, project_crew(user_id))")
      .gte("scheduled_at", rangeStartIso)
      .lt("scheduled_at", rangeEndIso)
      .order("scheduled_at"),
    supabase.from("profiles").select("id, full_name").eq("active", true).order("full_name"),
  ]);
  if (visitsRes.error || projectsRes.error || inspectionsRes.error || peopleRes.error) {
    throw new Error("Couldn't load the calendar.");
  }

  const all = tech === "all";
  const onProject = (p: { foreman_id: string | null; project_crew: { user_id: string }[] }) =>
    all || p.foreman_id === tech || p.project_crew.some((c) => c.user_id === tech);

  const data: CalendarData = {
    bars: projectsRes.data.filter(onProject).map((p) => ({
      id: p.id,
      start: p.start_date!,
      end: p.end_date ?? p.start_date!,
      label: `${p.project_number} ${p.name}`,
      href: `/projects/${p.id}`,
      status: p.status,
    })),
    items: [
      ...visitsRes.data
        .filter((v) => all || v.lead_tech_id === tech || v.visit_helpers.some((h) => h.user_id === tech))
        .filter((v) => v.service_call)
        .map((v) => {
          const job = v.service_call!;
          const helpers = v.visit_helpers.length;
          return {
            id: `v-${v.id}`,
            kind: "visit" as const,
            date: toOhiDateString(v.starts_at),
            startsAt: v.starts_at,
            endsAt: v.ends_at,
            title: `${job.job_number} ${job.issue_description}`,
            detail: [
              v.lead?.full_name + (helpers ? ` +${helpers}` : ""),
              job.site && (job.site.name?.trim() || `${job.site.address_line1}, ${job.site.city}`),
            ]
              .filter(Boolean)
              .join(" · "),
            href: `/jobs/${job.id}`,
          };
        }),
      ...inspectionsRes.data
        .filter((i) => i.project && i.scheduled_at && onProject(i.project))
        .map((i) => ({
          id: `i-${i.id}`,
          kind: "inspection" as const,
          date: toOhiDateString(i.scheduled_at!),
          startsAt: i.scheduled_at!,
          endsAt: null,
          title: `Inspection: ${i.name}`,
          detail: `${i.project!.project_number} ${i.project!.name}`,
          href: `/projects/${i.project!.id}`,
          result: i.result,
        })),
    ].sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
  };

  const title =
    view === "month"
      ? monthFmt.format(utc(anchor))
      : view === "day"
        ? dayFmt.format(utc(anchor))
        : `${shortFmt.format(utc(range.start))} – ${shortFmt.format(utc(lastDay))}, ${lastDay.slice(0, 4)}`;
  const href = (v: CalendarView, d: string) => calendarHref(v, d, tech, defaultTech);

  return (
    <>
      <PageHeader title="Calendar" />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Link
            href={href(view, shiftAnchor(view, anchor, -1))}
            className={buttonVariants({ variant: "outline", size: "icon" })}
            aria-label={`Previous ${view}`}
          >
            <ChevronLeft />
          </Link>
          <Link href={href(view, today)} className={buttonVariants({ variant: "outline" })}>
            Today
          </Link>
          <Link
            href={href(view, shiftAnchor(view, anchor, 1))}
            className={buttonVariants({ variant: "outline", size: "icon" })}
            aria-label={`Next ${view}`}
          >
            <ChevronRight />
          </Link>
        </div>
        <h2 className="mr-auto px-1 text-lg font-semibold">{title}</h2>
        <TechFilter
          value={tech}
          people={peopleRes.data.map((p) => ({ id: p.id, name: p.id === user.id ? `${p.full_name} (me)` : p.full_name }))}
        />
        <div className="flex gap-1 text-sm">
          {CALENDAR_VIEWS.map((v) => (
            <Link
              key={v}
              href={href(v, anchor)}
              className={cn(
                "rounded-md px-3 py-1.5 capitalize",
                v === view ? "bg-primary text-primary-foreground" : "hover:bg-accent",
              )}
            >
              {v}
            </Link>
          ))}
        </div>
      </div>

      <CalendarGrid
        view={view}
        weeks={range.weeks}
        month={anchor.slice(0, 7)}
        today={today}
        nowMinute={ohiMinuteOfDay(now)}
        data={data}
        dayHref={(d) => href("day", d)}
      />
    </>
  );
}
