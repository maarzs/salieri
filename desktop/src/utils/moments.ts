export type Moment = 'pat' | 'poke' | 'feed' | 'play' | 'dress' | 'focus' | 'task' | 'routine' | 'room' | 'walk' | 'perch' | 'carry' | 'butterfly' | 'comet' | 'sneeze';

export type Journal = {
  entries: { day: string; line: string; kind: Moment }[];
  stickers: Partial<Record<Moment, string>>;
  counts: Partial<Record<Moment, number>>;
};

export const moments: Moment[] = [
  'pat', 'poke', 'feed', 'play', 'dress', 'focus', 'task', 'routine',
  'room', 'walk', 'perch', 'carry', 'butterfly', 'comet', 'sneeze',
];

const MAX_ENTRIES = 60;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const isMoment = (v: unknown): v is Moment =>
  typeof v === 'string' && (moments as string[]).includes(v);

const isDay = (s: string): boolean => {
  if (!DAY_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

const pad = (n: number) => (n < 10 ? '0' + n : String(n));

const dayOf = (now: number): string => {
  const t = Number.isFinite(now) ? now : 0;
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return '1970-01-01';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const fresh = (): Journal => ({ entries: [], stickers: {}, counts: {} });

export const stickers: Partial<Record<Moment, { name: string; hint: string; goal: number }>> = {
  pat: { name: 'Soft Paws', hint: 'Stroke my hair back and forth.', goal: 3 },
  poke: { name: 'Bouncy Boop', hint: 'Poke me and see what happens.', goal: 3 },
  feed: { name: 'Snack Buddy', hint: 'Share a treat with me.', goal: 3 },
  play: { name: 'Playmate', hint: 'Let us play together.', goal: 3 },
  dress: { name: 'Little Stylist', hint: 'Try dressing me up.', goal: 2 },
  focus: { name: 'Focus Friend', hint: 'Sit with me while you focus.', goal: 2 },
  task: { name: 'Task Tamer', hint: 'Finish a task together.', goal: 2 },
  routine: { name: 'Daily Rhythm', hint: 'Keep a little routine with me.', goal: 2 },
  room: { name: 'Cozy Corner', hint: 'Tidy or decorate our room.', goal: 2 },
  walk: { name: 'Stroll Pal', hint: 'Take a little walk with me.', goal: 3 },
  perch: { name: 'Perch Pals', hint: 'Let me perch by you.', goal: 3 },
  carry: { name: 'Carry On', hint: 'Carry me along for a bit.', goal: 3 },
  butterfly: { name: 'Butterfly Guest', hint: 'Try watering the plant three times.', goal: 1 },
  comet: { name: 'Comet Wish', hint: 'Flick the lamp three times.', goal: 1 },
  sneeze: { name: 'Little Achoo', hint: 'Try three quick pokes.', goal: 1 },
};

export function restoreJournal(raw: string | null): Journal {
  if (typeof raw !== 'string' || raw.length === 0) return fresh();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fresh();
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return fresh();
  const p = parsed as Record<string, unknown>;
  const out = fresh();
  const seen = new Set<string>();
  if (Array.isArray(p.entries)) {
    for (const e of p.entries) {
      if (typeof e !== 'object' || e === null) continue;
      const r = e as Record<string, unknown>;
      if (typeof r.day !== 'string' || !isDay(r.day)) continue;
      if (typeof r.line !== 'string' || r.line.trim().length === 0) continue;
      if (!isMoment(r.kind)) continue;
      const id = r.day + '|' + r.kind;
      if (seen.has(id)) continue;
      seen.add(id);
      out.entries.push({ day: r.day, line: r.line.slice(0, 160), kind: r.kind });
    }
  }
  if (out.entries.length > MAX_ENTRIES) out.entries = out.entries.slice(-MAX_ENTRIES);
  if (typeof p.stickers === 'object' && p.stickers !== null) {
    const s = p.stickers as Record<string, unknown>;
    for (const m of moments) {
      const v = s[m];
      if (typeof v === 'string' && v === stickers[m]?.name) out.stickers[m] = v;
    }
  }
  if (typeof p.counts === 'object' && p.counts !== null) {
    const c = p.counts as Record<string, unknown>;
    for (const m of moments) {
      const v = c[m];
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out.counts[m] = Math.floor(v);
    }
  }
  return out;
}

const memories: Record<Moment,[string,string]> = {
  pat: ["I was going to protest the headpats. Then I forgot why.", "Headpats received. I have decided to allow another."],
  poke: ["They found my ticklish spot. I’m moving it tomorrow.", "I was poked. My dignity took a small hit."],
  feed: ["We took a snack break. I got the good part.", "Rations shared. I saved a crumb for later."],
  play: ["We lost track of time playing together.", "I took a break from standing guard to play."],
  dress: ["I tried a different look in the mirror.", "Uniform adjusted. I checked the mirror twice."],
  focus: ["We worked side by side until the bell. I filled a whole page.", "We finished a focus session. The quiet suited me."],
  task: ["We crossed a task off the list. Such a satisfying little tick.", "One less task between us and a quiet evening."],
  routine: ["We kept a promise to ourselves today.", "Another day of practice. We showed up."],
  room: ["We moved the furniture. I like this corner.", "We rearranged our quarters today."],
  walk: ["I took a little walk across the desktop.", "I went on patrol. The desk is secure."],
  perch: ["I sat on a ledge and swung my feet.", "I found a good lookout on a window ledge."],
  carry: ["I got a lift today. My hair is still a mess.", "We changed posts. I was carried there."],
  butterfly: ["A butterfly nearly landed on my nose!", "A winged visitor landed on my hair. I kept still."],
  comet: ["A shooting star! I’m keeping my wish a secret.", "I saw a comet. There was just enough time for a wish."],
  sneeze: ["I sneezed so hard I scared myself.", "Achoo. I hope nobody heard that."],
};

export function remember(j: Journal, kind: Moment, now: number, male: boolean): Journal {
  const base = j;
  if (!isMoment(kind)) return base;
  const day = dayOf(now);
  const entries = base.entries.slice();
  const counts: Partial<Record<Moment, number>> = { ...base.counts };
  const cur = counts[kind] ?? 0;
  counts[kind] = cur + 1;
  const already = entries.some((e) => e.day === day && e.kind === kind);
  if (!already) {
    entries.push({ day, line: memories[kind][male ? 1 : 0], kind });
    if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);
  }
  const unlocked: Partial<Record<Moment, string>> = { ...base.stickers };
  const goal = stickers[kind]?.goal ?? 1;
  if (unlocked[kind] === undefined && (counts[kind] ?? 0) >= goal) unlocked[kind] = stickers[kind]!.name;
  return { entries, stickers: unlocked, counts };
}
