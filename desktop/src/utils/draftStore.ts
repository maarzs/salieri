const MAX_DRAFT_LENGTH = 20000;
const MAX_DRAFTS = 20;

function validId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function validText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= MAX_DRAFT_LENGTH;
}

export function restoreDrafts(raw: string | null): Map<number, string> {
  const drafts = new Map<number, string>();
  if (raw === null) return drafts;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return drafts;

    for (const entry of parsed) {
      if (!Array.isArray(entry) || entry.length !== 2) continue;
      const [id, text] = entry;
      if (!validId(id) || !validText(text)) continue;
      drafts.delete(id);
      drafts.set(id, text);
    }

    while (drafts.size > MAX_DRAFTS) {
      const oldest = drafts.keys().next().value;
      if (oldest === undefined) break;
      drafts.delete(oldest);
    }
  } catch {
    return new Map<number, string>();
  }

  return drafts;
}

export function serializeDrafts(drafts: ReadonlyMap<number, string>): string {
  const entries: Array<[number, string]> = [];
  for (const [id, text] of drafts) {
    if (!validId(id) || !validText(text)) continue;
    entries.push([id, text]);
  }
  return JSON.stringify(entries.slice(-MAX_DRAFTS));
}
