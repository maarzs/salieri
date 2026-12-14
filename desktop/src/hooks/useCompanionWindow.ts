import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

// Cache a small alpha mask per loaded sprite. A CSS hit test alone includes
// the large transparent margins on either side of the character.
const masks = new WeakMap<HTMLImageElement, ImageData>();
function hitsCharacter(image: HTMLImageElement, x: number, y: number) {
  const rect = image.getBoundingClientRect();
  if (!image.complete || !image.naturalWidth || !rect.width || !rect.height) return false;
  // object-fit: contain centers the image in its square CSS box.
  const scale = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  const u = (x - rect.left - (rect.width - width) / 2) / width;
  const v = (y - rect.top - (rect.height - height) / 2) / height;
  if (u < 0 || u >= 1 || v < 0 || v >= 1) return false;
  let mask = masks.get(image);
  if (!mask) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 160;
    const context = canvas.getContext('2d');
    if (!context) return true;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    mask = context.getImageData(0, 0, canvas.width, canvas.height);
    masks.set(image, mask);
  }
  const col = Math.floor(u * mask.width);
  const row = Math.floor(v * mask.height);
  return mask.data[4 * (row * mask.width + col) + 3] > 16;
}

export function useCompanionWindow(expanded: boolean) {
  const [hovering, setHovering] = useState(false);
  const pressed = useRef(false);

  useEffect(() => {
    const size = expanded ? { width: 380, height: 600 } : { width: 380, height: 404 };
    invoke('resize_window', { ...size, expanded }).catch(console.error);
    let ignoring = !expanded;
    const passThrough = (ignore: boolean) => invoke('set_clickthrough', { ignore }).catch(console.error);
    passThrough(ignoring);
    setHovering(false);
    if (expanded) return;

    let active = true;
    let overControls = false;
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    let outside = false;
    const down = () => { pressed.current = true; };
    const up = () => {
      pressed.current = false;
      if (outside && !ignoring) {
        ignoring = true;
        passThrough(true);
      }
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    window.addEventListener('lostpointercapture', up, true);
    window.addEventListener('blur', up);

    const unlisten = listen<[number, number] | null>('cursor-in-window', ({ payload }) => {
      if (!active) return;
      const target = payload && document.elementFromPoint(...payload);
      const image = target?.closest('.mascot')?.querySelector('img');
      const onCharacter = !!(payload && image && hitsCharacter(image, ...payload));
      const over = onCharacter || !!target?.closest('.compact-input');
      if (over !== overControls) {
        overControls = over;
        clearTimeout(hideTimer);
        if (over) setHovering(true);
        else hideTimer = setTimeout(() => setHovering(false), 500);
      }
      // A fast drag can leave the old window before the move reaches Windows.
      outside = !payload;
      if (pressed.current) return;
      const ignore = !over && !target?.closest('.speech-bubble--visible');
      if (ignore !== ignoring) {
        ignoring = ignore;
        passThrough(ignore);
      }
    });
    return () => {
      active = false;
      pressed.current = false;
      clearTimeout(hideTimer);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      window.removeEventListener('lostpointercapture', up, true);
      window.removeEventListener('blur', up);
      unlisten.then(fn => fn());
    };
  }, [expanded]);
  return hovering;
}
