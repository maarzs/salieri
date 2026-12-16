export type Trait = 'warmth' | 'wit' | 'playfulness' | 'curiosity';
export type Moment = 'pat' | 'poke' | 'feed' | 'play';
export type Card = {
  name: string;
  description: string;
  personality: string;
  scenario: string;
  first_mes: string;
  mes_example: string;
  alternate_greetings: string[];
  creator_notes: string;
  tags: string[];
  creator: string;
  character_version: string;
  avatar: 'male' | 'female';
  traits: Record<Trait, number>;
  reactions: Record<Moment, string[]>;
};

const TRAITS: Trait[] = ['warmth', 'wit', 'playfulness', 'curiosity'];
const MOMENTS: Moment[] = ['pat', 'poke', 'feed', 'play'];
const AVATARS: ReadonlyArray<'male' | 'female'> = ['male', 'female'];

const LIMITS = {
  name: 48,
  long: 8000,
  firstMes: 1000,
  greeting: 1000,
  greetings: 8,
  tag: 64,
  tags: 20,
  meta: 128,
  reaction: 180,
  reactions: 8,
} as const;

export type Library = {active:number;cards:Card[]};

export function renderLine(text:string, name:string) {
  return text.replace(/\{\{(char|user)\}\}/gi,(_,key:string)=>key.toLowerCase()==='char'?name:'you');
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(message: string): never {
  throw new Error(`Invalid character card: ${message}`);
}

function requireString(value: unknown, field: string, max: number): string {
  if (value === undefined) return '';
  if (typeof value !== 'string') fail(`${field} must be a string`);
  if (value.length > max) fail(`${field} exceeds ${max} characters`);
  return value;
}

function stringList(value: unknown, field: string, maxItems: number, maxLen: number): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) fail(`${field} must be an array`);
  if (value.length > maxItems) fail(`${field} exceeds ${maxItems} entries`);
  return value.map((item, index) => {
    if (typeof item !== 'string') fail(`${field}[${index}] must be a string`);
    if (item.length > maxLen) fail(`${field}[${index}] exceeds ${maxLen} characters`);
    return item;
  });
}

function clampTrait(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(100, Math.max(0, Math.round(value)));
}

function readTraits(raw: unknown): Record<Trait, number> {
  const source = isObject(raw) ? raw : {};
  const result = {} as Record<Trait, number>;
  for (const trait of TRAITS) result[trait] = clampTrait(source[trait], 50);
  return result;
}

function readReactions(raw: unknown): Record<Moment, string[]> {
  const source = isObject(raw) ? raw : {};
  const result = {} as Record<Moment, string[]>;
  for (const moment of MOMENTS) {
    const value = source[moment];
    result[moment] = value === undefined
      ? []
      : stringList(value, `extensions.salieri.reactions.${moment}`, LIMITS.reactions, LIMITS.reaction);
  }
  return result;
}

function readAvatar(value: unknown, fallback: 'male' | 'female'): 'male' | 'female' {
  return value === 'male' || value === 'female' ? value : fallback;
}

function isV2(root: Json): boolean {
  return typeof root.spec === 'string' && root.spec==='chara_card_v2'
    && isObject(root.data);
}

function toCard(root: Json, fallback: 'male' | 'female'): Card {
  const v2 = isV2(root);
  if (root.spec!==undefined && !v2) fail('choose a V2 or legacy JSON card');
  const source = v2 ? (root.data as Json) : root;
  const rawName = requireString(source.name, 'name', LIMITS.name).trim();
  if (rawName.length < 1 || rawName.length > LIMITS.name) {
    fail(`name must be 1..${LIMITS.name} characters after trimming`);
  }

  const description = requireString(source.description, 'description', LIMITS.long);
  const personality = requireString(source.personality, 'personality', LIMITS.long);
  if (description.trim().length === 0 && personality.trim().length === 0) {
    fail('personality or description is required');
  }

  const extensions = v2 && isObject(source.extensions) ? source.extensions : {};
  const salieri = isObject(extensions.salieri) ? extensions.salieri : {};

  return {
    name: rawName,
    description,
    personality,
    scenario: requireString(source.scenario, 'scenario', LIMITS.long),
    first_mes: requireString(source.first_mes, 'first_mes', LIMITS.firstMes),
    mes_example: requireString(source.mes_example, 'mes_example', LIMITS.long),
    alternate_greetings: stringList(
      source.alternate_greetings,
      'alternate_greetings',
      LIMITS.greetings,
      LIMITS.greeting,
    ),
    creator_notes: requireString(source.creator_notes, 'creator_notes', LIMITS.long),
    tags: stringList(source.tags, 'tags', LIMITS.tags, LIMITS.tag),
    creator: requireString(source.creator, 'creator', LIMITS.meta),
    character_version: requireString(source.character_version, 'character_version', LIMITS.meta),
    avatar: readAvatar(salieri.avatar, fallback),
    traits: readTraits(salieri.traits),
    reactions: readReactions(salieri.reactions),
  };
}

export function parseCard(json: string, fallback: 'male' | 'female'): Card {
  if (typeof json !== 'string') fail('input must be a JSON string');
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    fail('input is not valid JSON');
  }
  if (!isObject(parsed)) fail('top-level value must be an object');
  return toCard(parsed, fallback === 'male' ? 'male' : 'female');
}

export function serializeCard(card: Card): string {
  const traits = {} as Record<Trait, number>;
  for (const trait of TRAITS) traits[trait] = clampTrait(card.traits?.[trait], 50);

  const reactions = {} as Record<Moment, string[]>;
  for (const moment of MOMENTS) {
    reactions[moment] = stringList(
      card.reactions?.[moment],
      `extensions.salieri.reactions.${moment}`,
      LIMITS.reactions,
      LIMITS.reaction,
    );
  }

  const data = {
    name: requireString(card.name, 'name', LIMITS.name).trim(),
    description: requireString(card.description, 'description', LIMITS.long),
    personality: requireString(card.personality, 'personality', LIMITS.long),
    scenario: requireString(card.scenario, 'scenario', LIMITS.long),
    first_mes: requireString(card.first_mes, 'first_mes', LIMITS.firstMes),
    mes_example: requireString(card.mes_example, 'mes_example', LIMITS.long),
    creator_notes: requireString(card.creator_notes, 'creator_notes', LIMITS.long),
    system_prompt: '',
    post_history_instructions: '',
    alternate_greetings: stringList(
      card.alternate_greetings,
      'alternate_greetings',
      LIMITS.greetings,
      LIMITS.greeting,
    ),
    tags: stringList(card.tags, 'tags', LIMITS.tags, LIMITS.tag),
    creator: requireString(card.creator, 'creator', LIMITS.meta),
    character_version: requireString(card.character_version, 'character_version', LIMITS.meta),
    extensions: {
      salieri: {
        avatar: AVATARS.includes(card.avatar) ? card.avatar : 'male',
        traits,
        reactions,
      },
    },
  };

  return JSON.stringify({ spec: 'chara_card_v2', spec_version: '2.0', data });
}
