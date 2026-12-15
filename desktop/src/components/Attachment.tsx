import React from 'react';
import { Icon } from './Icon';

// Only a user-selected image can enter the conversation. The encoded frame
// stays below the WebSocket message limit and contains no EXIF metadata.
export async function prepareImage(file: File) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 15*1024*1024)
    throw new Error('Choose a PNG, JPEG or WebP under 15 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Cannot read image.');
    for (const max of [1600,1280,960,640]) {
      const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const url = canvas.toDataURL('image/jpeg',.86);
      if (url.length <= 820000) return url;
    }
    throw new Error('Try a smaller image.');
  } finally { bitmap.close(); }
}

export function Attachment({ image, label, clear }: { image:string; label:string; clear:()=>void }) {
  return <div className="attachment">
    {image.startsWith('data:') && <img alt="Selected attachment" src={image} />}
    <span>{image.startsWith('data:') ? <>Shared once with <strong>{label}</strong> when you press Send. Requires a vision model.</> : image}</span>
    <button title="Remove attachment" type="button" aria-label="Remove attachment" onClick={clear}><Icon name="close"/></button>
  </div>;
}
