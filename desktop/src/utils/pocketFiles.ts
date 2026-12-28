import { zipSync } from 'fflate';

export const POCKET_MAX_FILES = 12;
export const POCKET_MAX_BYTES = 32 * 1024 * 1024;

const MAX_NAME_BYTES = 200;
const MAX_IMAGE_PIXELS = 40_000_000;
const MAX_IMAGE_SIDE = 16_384;
const TARGET_MAX_SIDE = 1600;
const JPEG_QUALITY = 0.88;

const WINDOWS_RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i;
const FORBIDDEN_ENTRY_NAMES = new Set([
  '__proto__',
  'prototype',
  'constructor',
]);

/** Returns an error message, or an empty string when the selection is acceptable. */
export function validatePocket(files: File[]): string {
  if (!Array.isArray(files)) return 'No files selected.';
  if (files.length > POCKET_MAX_FILES) {
    return `Pocket holds at most ${POCKET_MAX_FILES} files; received ${files.length}.`;
  }

  let total = 0;
  for (const file of files) {
    if (!file || typeof file.name !== 'string') {
      return 'One of the selected files is unreadable.';
    }
    const name = file.name;
    if (!name || !name.trim()) return 'A selected file has no name.';
    if (name.length > 255 || new TextEncoder().encode(name).length > MAX_NAME_BYTES) {
      return `Filename is too long: ${name.slice(0, 40)}...`;
    }
    if (name.includes('/') || name.includes('\\')) {
      return `Filename must not contain path separators: ${name}`;
    }
    if (name === '.' || name === '..' || name.includes('..')) {
      return `Filename must not contain path components: ${name}`;
    }
    // Control characters cannot appear in a display-safe filename.
    if (/[\u0000-\u001f\u007f]/.test(name)) {
      return `Filename contains control characters: ${JSON.stringify(name)}`;
    }
    if (/[<>:"|?*]/.test(name)) {
      return `Filename contains reserved characters: ${name}`;
    }
    if (name.endsWith('.') || name.endsWith(' ') || name.startsWith(' ')) {
      return `Filename must not start with a space or end with a dot/space: ${name}`;
    }
    const stem = name.split('.')[0].trimEnd();
    if (WINDOWS_RESERVED.test(stem) || FORBIDDEN_ENTRY_NAMES.has(stem.toLowerCase())) {
      return `Filename is reserved: ${name}`;
    }
    const size = file.size;
    total += size;
    if (!Number.isSafeInteger(size) || size < 0) return `File has an invalid size: ${name}`;
    if (total > POCKET_MAX_BYTES) {
      return `Pocket exceeds ${Math.round(POCKET_MAX_BYTES / (1024 * 1024))} MiB total.`;
    }
  }
  return '';
}

function uniqueEntryName(cleaned: string, used: Set<string>): string {
  const dot = cleaned.lastIndexOf('.');
  const stem = dot > 0 ? cleaned.slice(0, dot) : cleaned;
  const ext = dot > 0 ? cleaned.slice(dot) : '';
  let candidate = cleaned;
  let counter = 1;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${stem} (${counter++})${ext}`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

export async function packPocket(files: File[]): Promise<Blob> {
  const problem = validatePocket(files);
  if (problem) throw new Error(problem);

  const entries: Record<string, Uint8Array> = Object.create(null);
  const used = new Set<string>();
  if(!files.length)throw new Error('Choose a file first.');
  for (const file of files) {
    const name = uniqueEntryName(file.name, used);
    entries[name] = new Uint8Array(await file.arrayBuffer());
  }
  const zipped = zipSync(entries, { level: 6 });
  return new Blob([new Uint8Array(zipped)], { type: 'application/zip' });
}

const SUPPORTED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

async function loadImage(blob: Blob, signal?: AbortSignal): Promise<HTMLImageElement> {
  signal?.throwIfAborted();
  const url=URL.createObjectURL(blob);
  const image=new Image();
  const stop=()=>image.removeAttribute('src');
  signal?.addEventListener('abort',stop,{once:true});
  try {
    image.src=url;
    await image.decode();
    signal?.throwIfAborted();
    return image;
  } catch {
    signal?.throwIfAborted();
    throw new Error('Unable to decode image.');
  } finally {
    signal?.removeEventListener('abort',stop);
    URL.revokeObjectURL(url);
  }
}

export async function shrinkPicture(file: File, signal?:AbortSignal): Promise<Blob> {
  if (!file || !SUPPORTED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Only PNG, JPEG and WebP pictures can be shrunk.');
  }
  const image = await loadImage(file,signal);
  signal?.throwIfAborted();
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) throw new Error('Image has no dimensions.');
  if (width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE || width * height > MAX_IMAGE_PIXELS) {
    throw new Error('Image dimensions are too large to process safely.');
  }

  const scale = Math.min(1, TARGET_MAX_SIDE / Math.max(width, height));
  const outW = Math.max(1, Math.round(width * scale));
  const outH = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image canvas is unavailable.');

  // Transparency (PNG/WebP) is flattened onto white before JPEG encoding.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, outW, outH);

  const jpeg=await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Unable to encode shrunk picture.'))),
      'image/jpeg',
      JPEG_QUALITY,
    );
  });
  signal?.throwIfAborted();
  return jpeg;
}
