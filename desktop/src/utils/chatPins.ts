export function readPins(raw: string | null): number[] {
  if (raw === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const pins: number[] = [];
  for (const value of parsed) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) continue;
    if (pins.includes(value)) continue;
    pins.push(value);
    if (pins.length === 10) break;
  }
  return pins;
}

export function togglePin(pins: number[], id: number): number[] | null {
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) return null;
  if (!Array.isArray(pins)) return null;
  const clean: number[] = [];
  for (const value of pins) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) return null;
    if (!clean.includes(value)) clean.push(value);
  }
  if (clean.length > 10) return null;
  if (clean.includes(id)) return clean.filter((value) => value !== id);
  if (clean.length >= 10) return null;
  return [id, ...clean];
}

export function pinnedFirst<T extends { id: number }>(threads: T[], pins: number[]): T[] {
  const byId = new Map<number, T>();
  for (const thread of threads) {
    if (!byId.has(thread.id)) byId.set(thread.id, thread);
  }
  const pinned: T[] = [];
  const seen = new Set<number>();
  for (const id of pins) {
    if (seen.has(id)) continue;
    seen.add(id);
    const thread = byId.get(id);
    if (thread !== undefined) pinned.push(thread);
  }
  const rest = threads.filter((thread) => !seen.has(thread.id));
  return [...pinned, ...rest];
}
