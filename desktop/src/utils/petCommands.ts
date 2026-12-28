import type { Action, Food, Wear } from './pet';

export type PetCommand = Action | 'open' | 'Postcard' | 'Garden' | 'Room' | 'Stickers' | 'Diary' | 'Life' | 'walk' | 'perch';


type Noun = {kind: 'food'; item: Food} | {kind: 'wear'; item: Wear};

const NOUNS: Record<string, Noun> = {
  tea: {kind: 'food', item: 'tea'},
  coffee: {kind: 'food', item: 'coffee'},
  cake: {kind: 'food', item: 'cake'},
  strawberry: {kind: 'food', item: 'berry'},
  strawberries: {kind: 'food', item: 'berry'},
  berry: {kind: 'food', item: 'berry'},
  berries: {kind: 'food', item: 'berry'},
  ears: {kind: 'wear', item: 'ears'},
  'cat ears': {kind: 'wear', item: 'ears'},
  crown: {kind: 'wear', item: 'crown'},
  glasses: {kind: 'wear', item: 'glasses'},
  'eye glasses': {kind: 'wear', item: 'glasses'},
  flower: {kind: 'wear', item: 'flower'},
  bow: {kind: 'wear', item: 'bow'},
};

// Only intercept direct, complete requests. In particular, leave sleep mode,
// timers, questions about pets and requests to read aloud to the assistant.
export function parsePetCommand(text: string): PetCommand | null {
  const s = text.normalize('NFKC').toLowerCase().trim().replace(/[.!]+$/, '')
    .replace(/\s+/g, ' ').replace(/^(?:salieri,? )?(?:please,? )?/, '').replace(/,? please$/, '');

  const direct=s.replace(/^(?:can|could|would) you (?:please )?/, '').replace(/\?$/, '');
  if (/^(?:open|show|visit)(?: me)? (?:the |your |our |my )?(?:window |flower )?garden$/.test(direct)||direct==='buka kebun') return 'Garden';
  if (/^(?:open|make|create|take) (?:a |the |my )?postcard$/.test(direct)||direct==='buat kartu pos') return 'Postcard';
  if (/^(?:open|show)(?: me)? (?:the |your |our |my )?(?:companion |pet )?room$/.test(direct)) return 'Room';
  if (/^(?:open|show)(?: me)? (?:the |your |our |my )?(?:companion |pet )?(?:diary|sticker book)$/.test(direct)) return direct.endsWith('sticker book')?'Stickers':'Diary';
  if (/^(?:open|show)(?: me)? (?:the )?(?:companion|pet) settings$/.test(direct)) return 'Life';
  if (/^(?:take a walk|go for a walk|walk around)(?: (?:on |across )?(?:my |the )?desktop)?$/.test(direct)) return 'walk';
  if (/^(?:sit|perch) on (?:the |my |this |a )?(?:window|window ledge|window edge)$/.test(direct)) return 'perch';
  if (/^(open|show) (?:the |your )?(wardrobe|companion|pet menu)$/.test(s)) return 'open';
  if (/^(?:pet|pat|head ?pat)(?: salieri| you| your head)?$/.test(s)) return {type:'play',activity:'pat'};
  if (/^poke(?: salieri| you| (?:your )?cheek)?$/.test(s)) return {type:'play',activity:'poke'};
  if (/^play (?:with (?:the )?)?ball$/.test(s)) return {type:'play',activity:'ball'};
  if (s === 'read a book') return {type:'play',activity:'read'};
  if (s === 'take a nap') return {type:'play',activity:'nap'};
  if (/^wave( at me)?$/.test(s)) return {type:'play',activity:'wave'};
  if (/^(remove|take off|clear) (?:all |your )?accessories$/.test(s)) return {type:'clear'};

  const match = /^(wear|put on|have|drink|eat|sip|feed(?: salieri| you)?|give (?:salieri|you)) (?:a |some |the |your )?(.+)$/.exec(s);
  if (!match) return null;
  const noun = NOUNS[match[2]];
  if (!noun) return null;
  if (match[1] === 'wear' || match[1] === 'put on')
    return noun.kind === 'wear' ? { type: 'wear', item: noun.item } : null;
  return noun.kind === 'food' ? { type: 'feed', item: noun.item } : null;
}
