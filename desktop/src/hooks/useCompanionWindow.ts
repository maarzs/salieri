import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

import { hitsRig } from '../components/mascotRig';

export function useCompanionWindow(expanded: boolean, sizePx: number) {
  const [hovering, setHovering] = useState(false);
  const pressed = useRef(false);

  useEffect(() => {
    const size = expanded ? { width: 420, height: 680 } : { width: 380, height: 404 + sizePx - 184 };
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
      const mascot = target?.closest('.mascot');
      const onCharacter = !!(payload && mascot && hitsRig(mascot, ...payload));
      const over = onCharacter || !!target?.closest('.compact-input, .floating-timer, .compact-stop, .orbit-menu__item, .check-bubble, .parcel-link');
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
  }, [expanded, sizePx]);
  return hovering;
}
