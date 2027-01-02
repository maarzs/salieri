export type Food = 'tea' | 'coffee' | 'cake' | 'berry';
export type Wear = 'ears' | 'crown' | 'glasses' | 'flower' | 'bow';
export type Item = Food | Wear;
export type Mode = 'assistant' | 'companion' | 'pet';
export type Activity = Food | 'pat' | 'poke' | 'ball' | 'read' | 'nap' | 'music' | 'wave';
export type Outfit = { head?: Wear; face?: Wear; pin?: Wear };
export type Look = { name: string; outfit: Outfit };
export type Pet = {
  mode: Mode;
  bond: number;
  stars: number;
  energy: number;
  fullness: number;
  stock: Record<Food, number>;
  owned: Wear[];
  outfit: Outfit;
  looks: Array<Look | null>;
  favorites: Food[];
  updated: number;
  lastPlay: number;
  earned: string[];
};
export type Action =
  | { type: 'feed'; item: Food }
  | { type: 'buy'; item: Item }
  | { type: 'wear'; item: Wear }
  | { type: 'clear' }
  | { type: 'remove'; item: Wear }
  | { type: 'saveLook'; slot: number; name: string }
  | { type: 'loadLook'; slot: number }
  | { type: 'forgetLook'; slot: number }
  | { type: 'play'; activity: Activity }
  | { type: 'mode'; mode: Mode }
  | { type: 'reward'; id: string; stars: number }
  | { type: 'tick' };

export const foods: Food[] = ['tea', 'coffee', 'cake', 'berry'];
export const wearables: Wear[] = ['ears', 'crown', 'glasses', 'flower', 'bow'];
export const items: Record<Item, { name: string; price: number; hint: string }> = {
  tea: { name: 'Tea', price: 6, hint: 'Warm and calming, a tiny cup of courage.' },
  coffee: { name: 'Coffee', price: 7, hint: 'A bright jolt of energy, with a dash of mischief.' },
  cake: { name: 'Cake', price: 9, hint: 'Sweet and celebratory — every crumb feels like a hug.' },
  berry: { name: 'Berry', price: 5, hint: 'Fresh, juicy, and a little bit wild.' },
  ears: { name: 'Cat ears', price: 12, hint: 'A pair of velvet cat ears.' },
  crown: { name: 'Crown', price: 24, hint: 'A tiny royal crown, for my most majestic moods.' },
  glasses: { name: 'Glasses', price: 16, hint: 'Smart round glasses — I can read stories twice as fast.' },
  flower: { name: 'Flower', price: 10, hint: 'A little bloom that smells like spring.' },
  bow: { name: 'Bow', price: 10, hint: 'A dainty bow to brighten up my day.' },
};

const clamp = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0);
const isFood = (v: unknown): v is Food => typeof v === 'string' && (foods as string[]).includes(v);
const isWear = (v: unknown): v is Wear => typeof v === 'string' && (wearables as string[]).includes(v);
const isMode = (v: unknown): v is Mode => v === 'assistant' || v === 'companion' || v === 'pet';
const isActivity = (v: unknown): v is Activity =>
  v === 'pat' || v === 'poke' || v === 'ball' || v === 'read' || v === 'nap' || v === 'music' || v === 'wave' || isFood(v);
const slotOf = (w: Wear): keyof Outfit => (w === 'ears' || w === 'crown' ? 'head' : w === 'glasses' ? 'face' : 'pin');

const PLAY_COOLDOWN = 30_000;
const REWARD_CAP = 200;
const LOOK_SLOTS = 3;
const LOOK_NAME_MAX = 24;

const freshStock = (): Record<Food, number> => ({ tea: 3, coffee: 3, cake: 2, berry: 3 });
const freshLooks = (): Array<Look | null> => Array.from({ length: LOOK_SLOTS }, () => null);
const isLookSlot = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < LOOK_SLOTS;
const cleanLookName = (v: unknown): string =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, LOOK_NAME_MAX).trim() : '';
const sanitizeOutfit = (value: unknown, ownedSet: Set<Wear>): Outfit => {
  const out: Outfit = {};
  if (typeof value === 'object' && value !== null) {
    const o = value as Record<string, unknown>;
    for (const slot of ['head', 'face', 'pin'] as const) {
      const w = o[slot];
      if (isWear(w) && slotOf(w) === slot && ownedSet.has(w)) out[slot] = w;
    }
  }
  return out;
};
const cloneOutfit = (o: Outfit): Outfit => ({ ...o });

export function restorePet(raw: string | null, now: number): Pet {
  const safeNow = Number.isFinite(now) ? now : 0;
  const base: Pet = {
    mode: 'companion',
    bond: 0,
    stars: 30,
    energy: 80,
    fullness: 60,
    stock: freshStock(),
    owned: ['ears', 'flower'],
    outfit: {},
    looks: freshLooks(),
    favorites: [],
    updated: safeNow,
    lastPlay: 0,
    earned: [],
  };
  if (typeof raw !== 'string' || raw.length === 0) return base;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return base;
  }
  if (typeof parsed !== 'object' || parsed === null) return base;
  const p = parsed as Record<string, unknown>;
  const stock = freshStock();
  if (typeof p.stock === 'object' && p.stock !== null) {
    const s = p.stock as Record<string, unknown>;
    for (const f of foods) {
      const v = s[f];
      if (typeof v === 'number' && Number.isFinite(v)) stock[f] = Math.max(0, Math.floor(v));
    }
  }
  const ownedSet = new Set<Wear>(['ears', 'flower']);
  if (Array.isArray(p.owned)) for (const w of p.owned) if (isWear(w)) ownedSet.add(w);
  const owned = wearables.filter((w) => ownedSet.has(w));
  const outfit = sanitizeOutfit(p.outfit, ownedSet);
  const looks = freshLooks();
  if (Array.isArray(p.looks)) {
    for (let i = 0; i < LOOK_SLOTS; i++) {
      const entry = p.looks[i];
      if (typeof entry !== 'object' || entry === null) continue;
      const e = entry as Record<string, unknown>;
      const name = cleanLookName(e.name);
      if (!name) continue;
      looks[i] = { name, outfit: sanitizeOutfit(e.outfit, ownedSet) };
    }
  }
  const favorites = Array.isArray(p.favorites) ? foods.filter((f) => (p.favorites as unknown[]).includes(f)) : [];
  const earned = Array.isArray(p.earned)
    ? Array.from(new Set((p.earned as unknown[]).filter((e): e is string => typeof e === 'string' && e.length > 0))).slice(-REWARD_CAP)
    : [];
  const updated = typeof p.updated === 'number' && Number.isFinite(p.updated) ? p.updated : safeNow;
  const number = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  const restored: Pet = {
    mode: isMode(p.mode) ? p.mode : 'companion',
    bond: clamp(number(p.bond, 0)),
    stars: Math.max(0, Math.floor(number(p.stars, 30))),
    energy: clamp(number(p.energy, 80)),
    fullness: clamp(number(p.fullness, 60)),
    stock,
    owned,
    outfit,
    looks,
    favorites,
    updated: Math.min(updated, safeNow),
    lastPlay: typeof p.lastPlay === 'number' && Number.isFinite(p.lastPlay) ? Math.min(p.lastPlay, safeNow) : 0,
    earned,
  };
  return settle(restored, now);
}

function settle(p: Pet, now: number): Pet {
  if (!Number.isFinite(now) || now <= p.updated) return p;
  const minutes = (now - p.updated) / 60000;
  if (minutes <= 0) return p;
  const energy = clamp(p.energy + minutes * 0.5);
  const fullness = clamp(p.fullness - minutes * 0.08);
  return { ...p, energy, fullness, updated: now };
}

export function level(p: Pet): number {
  return Math.max(1, Math.floor(Math.sqrt(Math.max(0, p.bond)) / 3) + 1);
}

export function mood(p: Pet): string {
  if (p.energy < 25) return 'sleepy';
  if (p.fullness < 25) return 'hungry';
  if (p.bond >= 60 && p.energy > 60) return 'radiant';
  if (p.bond >= 25) return 'happy';
  return 'curious';
}

// Keep the local pet loop independent of the provider. Custom card lines
// still win in usePet, and the actual inventory changes are shared.
type Lines = Record<Activity, string[]>;
const scientist: Lines = {
  tea: ['Let it steep. I can wait.', 'Tea works.'],
  coffee: ['Oh. You remembered.', 'Well. That fixes one variable.'],
  cake: ['I’ll need a second sample.', 'Half for you. Obviously.'],
  berry: ['Acidic. Interesting.', 'I should have predicted that.'],
  pat: ['Sure. If you like.', 'You’re enjoying this, huh.'],
  poke: ['Yep. Still here.', 'Same result as last time.'],
  ball: ['I calculated the arc. Mostly.', 'Again. I need a control.'],
  read: ['A footnote worth reading.', 'I marked your place.'],
  nap: ['Five minutes. Time me.', 'Wake me if the results change.'],
  music: ['Quietly. I’m working.', 'Fine. One more bar.'],
  wave: ['Oh, hey.', 'There you are. Coffee?'],
};
const conductor: Lines = {
  tea: ['A fine vintage. Proceed.', 'A pause, perfectly timed.'],
  coffee: ['Black. A decisive choice.', 'Excellent. I approve.'],
  cake: ['A fitting tribute.', 'A slice worthy of the occasion.'],
  berry: ['A sharp little accent.', 'A bold opening note.'],
  pat: ['Mind the hair. I have an image.', 'Yes, the applause is deserved.'],
  poke: ['You missed your cue.', 'A tap? I expected an ovation.'],
  ball: ['Watch the wrist.', 'A flawless return. Naturally.'],
  read: ['I shall annotate the score.', 'A little light criticism.'],
  nap: ['An intermission. By my decree.', 'Hold the applause.'],
  music: ['Watch my baton.', 'From the top. Follow my lead.'],
  wave: ['My public awaits.', 'Ah. My favorite audience.'],
};
const indonesian: Record<Activity, [string,string]> = {
  tea:['Teh juga boleh.','Jeda yang tepat.'], coffee:['Oh. Kamu ingat.','Kopi hitam. Seleramu bagus.'],
  cake:['Perlu sampel kedua.','Persembahan yang pantas.'], berry:['Asam. Menarik.','Nada pembuka yang berani.'],
  pat:['Ya, kalau kamu mau.','Hati-hati dengan rambutku.'], poke:['Uji lagi? Hasilnya sama.','Kau terlambat satu ketuk.'],
  ball:['Hitunganku hampir tepat.','Sempurna. Tentu saja.'], read:['Halamanmu sudah kutandai.','Saatnya menelaah partitur.'],
  nap:['Lima menit saja.','Aku putuskan kita jeda.'], music:['Pelan saja. Aku sedang kerja.','Ikuti aba-abaku.'],
  wave:['Oh. Kamu datang.','Ah, penonton kesayanganku.'],
};

function pick<T>(list: T[], seed: number): T {
  return list[Math.abs(Math.floor(seed)) % list.length];
}

export function act(p: Pet, a: Action, now: number, male: boolean, preferred?: Food, language:'en'|'id'='en'): { pet: Pet; message: string; activity?: Activity } {
  const safeNow = Number.isFinite(now) ? now : p.updated;
  const cur = settle(p, safeNow);
  const reply = (activity:Activity) => language==='id' ? indonesian[activity][male?1:0]
    : pick((male?conductor:scientist)[activity],safeNow+cur.bond);
  switch (a.type) {
    case 'feed': {
      if (!isFood(a.item)) return { pet: cur, message: 'That is not something I can eat.' };
      if (cur.stock[a.item] <= 0) return { pet: cur, message: `I am out of ${items[a.item].name.toLowerCase()} right now — no worries!` };
      const favorite: Food = preferred ?? (male ? 'coffee' : 'tea');
      const favNow = a.item !== favorite || cur.favorites.includes(favorite) ? cur.favorites : [...cur.favorites, favorite];
      const line = reply(a.item);
      const favLine = a.item !== favorite ? '' : language==='id' ? ' Favoritku.' : ' My favorite.';
      const next: Pet = {
        ...cur,
        stock: { ...cur.stock, [a.item]: cur.stock[a.item] - 1 },
        fullness: clamp(cur.fullness + 18),
        energy: clamp(cur.energy + (a.item === "coffee" ? 16 : 6)),
        bond: clamp(cur.bond + (a.item === favorite ? 9 : 6)),
        favorites: favNow,
      };
      return { pet: next, message: line + favLine, activity: a.item };
    }
    case 'buy': {
      if (!isFood(a.item) && !isWear(a.item)) return { pet: cur, message: 'I do not know that item.' };
      const price = items[a.item].price;
      if (isFood(a.item)) {
        if (cur.stars < price) return { pet: cur, message: 'Not enough stars yet — we can earn more together.' };
        return {
          pet: { ...cur, stars: cur.stars - price, stock: { ...cur.stock, [a.item]: cur.stock[a.item] + 1 } },
          message: `Bought some ${items[a.item].name.toLowerCase()}. ${items[a.item].hint}`,
        };
      }
      if (cur.owned.includes(a.item)) return { pet: cur, message: `I already own my ${items[a.item].name.toLowerCase()}.` };
      if (cur.stars < price) return { pet: cur, message: 'Not enough stars yet — we can earn more together.' };
      return {
        pet: { ...cur, stars: cur.stars - price, owned: wearables.filter((w) => cur.owned.includes(w) || w === a.item) },
        message: `Got my ${items[a.item].name.toLowerCase()}! ${items[a.item].hint}`,
      };
    }
    case 'wear': {
      if (!isWear(a.item)) return { pet: cur, message: 'That is not something I can wear.' };
      if (!cur.owned.includes(a.item)) return { pet: cur, message: 'Find that in the shop first.' };
      const slot = slotOf(a.item);
      return {
        pet: { ...cur, outfit: { ...cur.outfit, [slot]: a.item } },
        message: `Trying on my ${items[a.item].name.toLowerCase()}. How do I look?`,
      };
    }
    case 'remove': {
      const slot = slotOf(a.item);
      const outfit = { ...cur.outfit };
      if (outfit[slot] === a.item) delete outfit[slot];
      return { pet: { ...cur, outfit }, message: 'Back in the wardrobe.' };
    }
    case 'clear': {
      const had = Object.keys(cur.outfit).length > 0;
      return { pet: { ...cur, outfit: {} }, message: had ? 'All dressed down — back to my simple self.' : 'No accessories on right now.' };
    }
    case 'saveLook': {
      if (!isLookSlot(a.slot)) return { pet: cur, message: 'That wardrobe slot does not exist.' };
      const name = cleanLookName(a.name);
      if (!name) return { pet: cur, message: 'Give this look a name first.' };
      const looks = cur.looks.slice();
      looks[a.slot] = { name, outfit: cloneOutfit(cur.outfit) };
      return { pet: { ...cur, looks }, message: `Saved this look as “${name}”.` };
    }
    case 'loadLook': {
      if (!isLookSlot(a.slot)) return { pet: cur, message: 'That wardrobe slot does not exist.' };
      const look = cur.looks[a.slot];
      if (!look) return { pet: cur, message: 'That wardrobe slot is empty.' };
      const ownedSet = new Set(cur.owned);
      const outfit = sanitizeOutfit(look.outfit, ownedSet);
      return { pet: { ...cur, outfit }, message: `Wearing “${look.name}” again.` };
    }
    case 'forgetLook': {
      if (!isLookSlot(a.slot)) return { pet: cur, message: 'That wardrobe slot does not exist.' };
      if (!cur.looks[a.slot]) return { pet: cur, message: 'That wardrobe slot is already empty.' };
      const looks = cur.looks.slice();
      looks[a.slot] = null;
      return { pet: { ...cur, looks }, message: 'Cleared that saved look.' };
    }
    case 'play': {
      if (isFood(a.activity) || !isActivity(a.activity)) return { pet: cur, message: 'That is not a game I know.' };
      // Limit rewards, never the interaction itself.
      const reward = !cur.lastPlay || safeNow - cur.lastPlay >= PLAY_COOLDOWN;
      const line = reply(a.activity);
      const nap = a.activity === 'nap';
      const next: Pet = reward ? {
        ...cur,
        bond: clamp(cur.bond + 2),
        energy: clamp(cur.energy + (nap ? 12 : -3)),
        stars: cur.stars + 1,
        lastPlay: safeNow,
      } : cur;
      return { pet: next, message: line, activity: a.activity };
    }
    case 'mode': {
      if (!isMode(a.mode)) return { pet: cur, message: 'I do not know that mode.' };
      const lines = { assistant: 'I’ll stick to my desk.', companion: 'We can take little breaks together.', pet: 'I’ll make my own fun between chats.' };
      return { pet: { ...cur, mode: a.mode }, message: lines[a.mode] };
    }
    case 'reward': {
      if (typeof a.id !== 'string' || a.id.length === 0 || cur.earned.includes(a.id)) {
        return { pet: cur, message: 'Already counted that star — but thank you!' };
      }
      const gain = Math.max(0, Math.floor(Number(a.stars) || 0));
      const earned = [...cur.earned, a.id].slice(-REWARD_CAP);
      return {
        pet: { ...cur, stars: cur.stars + gain, bond: clamp(cur.bond + Math.min(gain, 5)), earned },
        message: gain > 0 ? `We earned ${gain} star${gain === 1 ? '' : 's'}!` : 'Thanks for the thought!',
      };
    }
    case 'tick':
      return { pet: cur, message: 'Just resting and keeping an eye on things.' };
    default:
      return { pet: cur, message: 'I am not sure what to do with that.' };
  }
}
