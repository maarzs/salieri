export interface FocusBlock {
  end: number;
  minutes: number;
}

export interface Routine {
  id: number;
  title: string;
  week: (boolean | null)[];
}

interface DayInfo {
  iso: string;
  scheduled: number;
  shortLabel: string;
  fullLabel: string;
  minutes: number;
  focusTimes: string[];
  routineRows: { title: string; status: "complete" | "pending" | "missed" | "not scheduled" }[];
  completedRoutines: number;
}



function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function parseLocalISODate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const dt = new Date(y, mo, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo || dt.getDate() !== d) return null;
  return dt;
}

function toLocalISO(dt: Date): string {
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

function addLocalDays(base: Date, delta: number): Date {
  // Construct from calendar parts so DST transitions never shift the date.
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + delta);
}

function startOfLocalDay(dt: Date): number {
  return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
}

function formatTime(ms: number): string {
  const d = new Date(ms);
  const h = d.getHours();
  const m = d.getMinutes();
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad(m)} ${ampm}`;
}

function formatMinutes(total: number): string {
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h} hr` : `${h} hr ${m} min`;
}

export function weekDays(blocks: FocusBlock[], today: Date, routines: Routine[]): DayInfo[] {
  const days: DayInfo[] = [];
  for (let offset = -6; offset <= 0; offset++) {
    const dt = addLocalDays(today, offset);
    const start = startOfLocalDay(dt);
    const end = startOfLocalDay(addLocalDays(dt, 1));
    const dayBlocks = blocks
      .filter(b => b.end >= start && b.end < end)
      .sort((a, b) => a.end - b.end);
    const iso = toLocalISO(dt);
    const isToday = offset === 0;
    const weekIdx = 6 + offset;
    const routineRows = routines.map(r => {
      const done = r.week[weekIdx];
      if (done == null) return { title: r.title, status: "not scheduled" as const };
      const status: DayInfo["routineRows"][number]["status"] = done
        ? "complete"
        : isToday ? "pending" : "missed";
      return { title: r.title, status };
    });
    const scheduled = routineRows.filter(r => r.status !== "not scheduled").length;
    const completedRoutines = routineRows.filter(r => r.status === "complete").length;
    days.push({
      iso,
      shortLabel: dt.toLocaleDateString("en-US", { weekday: "short" }),
      fullLabel: dt.toLocaleDateString("en-US", { weekday:"long", month:"short", day:"numeric" }),
      minutes: dayBlocks.reduce((s, b) => s + b.minutes, 0),
      focusTimes: dayBlocks.map(b => formatTime(b.end)),
      routineRows,
      completedRoutines,
      scheduled,
    });
  }
  return days;
}
