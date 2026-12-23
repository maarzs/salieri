import type {Board} from '../components/Organizer';

export type SearchItem = {
  kind: 'Notes' | 'Tasks' | 'Reminders';
  id: number;
  title: string;
  day?: string;
};

function localDay(seconds: number) {
  const date = new Date(seconds * 1000);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function rank(title: string, query: string) {
  const normalized = title.trim().toLowerCase();
  if (normalized === query) return 0;
  if (normalized.startsWith(query)) return 1;
  if (normalized.split(/\s+/).some(part => part.startsWith(query))) return 2;
  const at = normalized.indexOf(query);
  return at <= 0 ? 3 : 4 + at / 1000;
}

export function findItems(board: Board | null | undefined, query: string): SearchItem[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!board || words.length === 0) return [];
  const phrase = words.join(' ');
  const items: SearchItem[] = [];
  const push = (item: SearchItem) => {
    const title = item.title.toLowerCase();
    if (words.every(word => title.includes(word))) items.push(item);
  };

  for (const task of board.tasks ?? []) {
    push({ kind: 'Tasks', id: task.id, title: task.title, day: task.day });
  }
  for (const reminder of board.reminders ?? []) {
    if (reminder.kind !== 'reminder' || !Number.isFinite(new Date(reminder.fire_at*1000).getTime())) continue;
    push({
      kind: 'Reminders',
      id: reminder.id,
      title: reminder.message,
      day: localDay(reminder.fire_at),
    });
  }
  for (const note of board.notes ?? []) {
    push({ kind: 'Notes', id: note.id, title: note.content });
  }

  return items
    .map((item, index) => ({ item, index, score: rank(item.title, phrase) }))
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .slice(0, 8)
    .map(entry => entry.item);
}
