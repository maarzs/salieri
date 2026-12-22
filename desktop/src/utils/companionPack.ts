import { parseCard, serializeCard, type Card } from './cards';

export type Layer = 'base' | 'hair' | 'blink' | 'smile' | 'sad' | 'blush' | 'talk' | 'wide' | 'round';

export type Pack = {
  version: 1;
  name: string;
  avatar: 'female' | 'male';
  card?: Card;
  layers: Partial<Record<Layer, string>>;
  skin: { accent: string; panel: string; bubble: string; ink: string };
  motion: { blink: number; sway: number; bounce: number };
  expression: { smile:number; blush:number; mouth:number };
  voice: 'F4' | 'M4';
  favorite: 'tea' | 'coffee' | 'cake' | 'berry';
  sound?: string;
  background?: string;
};

const LIMIT = 12 * 1024 * 1024;
const LAYERS: readonly Layer[] = ['base', 'hair', 'blink', 'smile', 'sad', 'blush', 'talk', 'wide', 'round'];
const SOUND = /^data:audio\/wav;base64,([A-Za-z0-9+/]+={0,2})$/;
const PNG = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/;
const HEX = /^#[0-9a-fA-F]{6}$/;

function obj(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error(`Pack: ${field} must be an object`);
  return value as Record<string, unknown>;
}

function only(source: Record<string, unknown>, allowed: readonly string[], field: string): void {
  for (const key of Object.keys(source)) if (!allowed.includes(key)) throw new Error(`Pack: unknown field ${field}${key}`);
}

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || value.length > max) throw new Error(`Pack: invalid ${field}`);
  return value;
}

function color(value: unknown, field: string): string {
  if (typeof value !== 'string' || !HEX.test(value)) throw new Error(`Pack: ${field} must be a 6-digit hex color`);
  return value.toLowerCase();
}

function range(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`Pack: ${field} must be between ${min} and ${max}`);
  }
  return value;
}

function decode(url: string): Uint8Array {
  const binary = atob(url.slice(url.indexOf(',') + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function u32(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function signature(bytes: Uint8Array, expected: readonly number[]): boolean {
  return bytes.length >= expected.length && expected.every((value, index) => bytes[index] === value);
}

function png(value: unknown, field: string): { url: string; width: number; height: number; alpha: boolean } {
  if (typeof value !== 'string' || value.length > LIMIT || !PNG.test(value)) {
    throw new Error(`Pack: ${field} must be a PNG data URL`);
  }
  const bytes = decode(value);
  const pngSig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!signature(bytes, pngSig) || bytes.length < 33 || bytes[12] !== 73 || bytes[13] !== 72 || bytes[14] !== 68 || bytes[15] !== 82) {
    throw new Error(`Pack: ${field} is not a valid PNG`);
  }
  const width = u32(bytes, 16);
  const height = u32(bytes, 20);
  const bitDepth = bytes[24];
  const colorType = bytes[25];
  if (!width || !height || width > 2048 || height > 2048) throw new Error(`Pack: ${field} exceeds 2048x2048`);
  if (![1, 2, 4, 8, 16].includes(bitDepth)) throw new Error(`Pack: ${field} has invalid PNG bit depth`);
  if (![0, 2, 3, 4, 6].includes(colorType)) throw new Error(`Pack: ${field} has invalid PNG color type`);
  return { url: value, width, height, alpha: colorType === 4 || colorType === 6 || colorType === 3 };
}

function wav(value: unknown): string {
  if (typeof value !== 'string' || value.length > LIMIT || !SOUND.test(value)) {
    throw new Error('Pack: sound must be a WAV data URL');
  }
  const bytes = decode(value);
  if (bytes.length < 12 || !signature(bytes, [82, 73, 70, 70]) || bytes[8] !== 87 || bytes[9] !== 65 || bytes[10] !== 86 || bytes[11] !== 69) {
    throw new Error('Pack: sound must contain RIFF/WAVE audio');
  }
  return value;
}

export function defaultPack(avatar: Pack['avatar']): Pack {
  return {
    version: 1,
    name: 'Salieri',
    avatar,
    layers: {},
    skin: { accent: '#7f8dff', panel: '#141824', bubble: '#232a3d', ink: '#f4f6ff' },
    expression:{smile:1,blush:1,mouth:1},
    motion: { blink: 4.5, sway: 1, bounce: 1 },
    voice: avatar === 'female' ? 'F4' : 'M4',
    favorite: avatar === 'male' ? 'coffee' : 'tea',
  };
}

export function parsePack(json: string): Pack {
  if (typeof json !== 'string' || (json.length > LIMIT || new TextEncoder().encode(json).length > LIMIT)) throw new Error('Pack: file must be under 12 MiB');
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { throw new Error('Pack: invalid JSON'); }
  const source = obj(raw, 'root');
  only(source, ['version', 'name', 'avatar', 'card', 'layers', 'skin', 'motion', 'expression', 'voice', 'favorite', 'sound', 'background'], 'root.');
  if (source.version !== 1) throw new Error('Pack: version must be 1');
  const name = text(source.name, 'name', 48);
  if (!name.trim()) throw new Error('Pack: name is required');
  if (source.avatar !== 'female' && source.avatar !== 'male') throw new Error('Pack: invalid avatar');
  const avatar = source.avatar;

  let card: Card | undefined;
  if (source.card !== undefined) {
    let encoded: string;
    try { encoded = serializeCard(parseCard(JSON.stringify(source.card), avatar)); } catch (error) {
      throw new Error(`Pack: invalid card: ${(error as Error).message}`);
    }
    card = parseCard(encoded, avatar);
    if (card.avatar !== avatar) throw new Error('Pack: card avatar must match pack avatar');
  }

  const layersSource = obj(source.layers, 'layers');
  only(layersSource, LAYERS, 'layers.');
  const layers: Partial<Record<Layer, string>> = {};
  let base: { width: number; height: number } | undefined;
  for (const layer of LAYERS) {
    const value = layersSource[layer];
    if (value === undefined) continue;
    const image = png(value, `layers.${layer}`);
    if (layer === 'base') {
      base = image;
      if (!image.alpha) throw new Error('Use a transparent PNG for the base.');
      layers[layer] = image.url;
    } else {
      if (!base) throw new Error('Pack: layers.base is required before overlay layers');
      if (image.width !== base.width || image.height !== base.height) throw new Error(`Pack: layers.${layer} dimensions must match base`);
      if (!image.alpha) throw new Error(`Pack: layers.${layer} must be transparent PNG`);
      layers[layer] = image.url;
    }
  }

  const skinSource = obj(source.skin, 'skin');
  only(skinSource, ['accent', 'panel', 'bubble', 'ink'], 'skin.');
  const skin = {
    accent: color(skinSource.accent, 'skin.accent'),
    panel: color(skinSource.panel, 'skin.panel'),
    bubble: color(skinSource.bubble, 'skin.bubble'),
    ink: color(skinSource.ink, 'skin.ink'),
  };

  const motionSource = obj(source.motion, 'motion');
  only(motionSource, ['blink', 'sway', 'bounce'], 'motion.');
  const motion = {
    blink: range(motionSource.blink, 'motion.blink', 0.5, 12),
    sway: range(motionSource.sway, 'motion.sway', 0, 2),
    bounce: range(motionSource.bounce, 'motion.bounce', 0, 2),
  };

  if (source.voice !== 'F4' && source.voice !== 'M4') throw new Error('Pack: invalid voice');
  const voice = source.voice;
  if (!['tea', 'coffee', 'cake', 'berry'].includes(source.favorite as string)) throw new Error('Pack: invalid favorite');
  const favorite = source.favorite as Pack['favorite'];

  let sound: string | undefined;
  if (source.sound !== undefined) sound = wav(source.sound);
  let background: string | undefined;
  if (source.background !== undefined) background = png(source.background, 'background').url;

  const face=source.expression===undefined ? defaultPack(avatar).expression : obj(source.expression,'expression');
  only(face,['smile','blush','mouth'],'expression.');
  const expression={
    smile:range(face.smile,'expression.smile',0,1.6),
    blush:range(face.blush,'expression.blush',0,1.6),
    mouth:range(face.mouth,'expression.mouth',.4,1.6),
  };
  const result: Pack = { version: 1, name, avatar, layers, skin, motion, expression, voice, favorite };
  if (card) result.card = card;
  if (sound) result.sound = sound;
  if (background) result.background = background;
  return result;
}

export function serializePack(p: Pack): string {
  const json = JSON.stringify({...p,card:p.card ? JSON.parse(serializeCard(p.card)) : undefined});
  parsePack(json);
  return json;
}
