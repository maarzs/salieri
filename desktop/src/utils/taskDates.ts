export type TaskDateTarget = 'today' | 'tomorrow' | 'monday' | 'weekend';

interface CivilDate {
  year: number;
  month: number;
  day: number;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function parseCivilDate(value: string): CivilDate | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function toCivilISO(date: CivilDate): string {
  return `${String(date.year).padStart(4, '0')}-${pad(date.month)}-${pad(date.day)}`;
}

function civilDayNumber(date: CivilDate): number {
  // Treat the civil date as midnight UTC. UTC has no DST, so this gives exact
  // elapsed civil days including leap days, independent of the local timezone.
  return Math.floor(Date.UTC(date.year, date.month - 1, date.day) / 86_400_000);
}

function civilDateFromDayNumber(dayNumber: number): CivilDate {
  const date = new Date(dayNumber * 86_400_000);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

function weekday(dayNumber: number): number {
  // Sunday = 0, Monday = 1, ..., Saturday = 6.
  return ((dayNumber + 4) % 7 + 7) % 7;
}

export function nextTaskDate(today: string, target: TaskDateTarget): string {
  const civil = parseCivilDate(today);
  if (!civil) return today;

  const current = civilDayNumber(civil);
  let delta: number;

  switch (target) {
    case 'today':
      delta = 0;
      break;
    case 'tomorrow':
      delta = 1;
      break;
    case 'monday': {
      const day = weekday(current);
      delta = day === 1 ? 7 : (8 - day) % 7;
      break;
    }
    case 'weekend': {
      const day = weekday(current);
      delta = day === 6 ? 7 : (6 - day + 7) % 7;
      break;
    }
    default:
      return today;
  }

  return toCivilISO(civilDateFromDayNumber(current + delta));
}

export function dayDistance(from: string, to: string): number {
  const start = parseCivilDate(from);
  const end = parseCivilDate(to);
  if (!start || !end) return 0;
  return civilDayNumber(end) - civilDayNumber(start);
}
