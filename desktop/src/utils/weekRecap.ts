import type {FocusBlock} from './week';

export interface WeekRecap {
  total: number;
  count: number;
  average: number;
  previous: number;
  best: Date | null;
  bestMinutes: number;
}

function startOfLocalDay(dt: Date): number {
  return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
}

function addLocalDays(base: Date, delta: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + delta);
}

export function weekRecap(blocks: FocusBlock[], today: Date): WeekRecap {
  const firstDay=startOfLocalDay(addLocalDays(today,-6));
  const windowEnd = startOfLocalDay(addLocalDays(today, 1));
  const previousStart = startOfLocalDay(addLocalDays(today, -13));

  const perDay = new Map<number, number>();
  let total = 0;
  let count = 0;
  let previous = 0;

  for (const block of blocks) {
    if (!block || typeof block !== 'object') continue;
    const {end, minutes} = block;
    if (typeof end !== 'number' || !Number.isFinite(end) || end < 0) continue;
    if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) continue;
    if (end >= windowEnd) continue;

    if (end >= firstDay) {
      const dayStart=startOfLocalDay(new Date(end));
      total += minutes;
      count += 1;
      perDay.set(dayStart, (perDay.get(dayStart) ?? 0) + minutes);
    } else if (end >= previousStart) {
      previous += minutes;
    }
  }

  let best: Date | null = null;
  let bestMinutes = 0;
  let bestStart = -Infinity;
  for (const [dayStart, minutes] of perDay) {
    if (minutes > bestMinutes || (minutes === bestMinutes && dayStart > bestStart)) {
      bestMinutes = minutes;
      bestStart = dayStart;
      best = new Date(dayStart);
    }
  }

  return {
    total,
    count,
    average: count === 0 ? 0 : Math.round(total / count),
    previous,
    best,
    bestMinutes,
  };
}
