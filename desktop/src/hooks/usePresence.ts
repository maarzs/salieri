import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { Settings } from '../types';
import type { VoiceSession } from '../utils/voiceSession';

interface Desktop { category: string; quiet: boolean; idle: number; playing: boolean }
const off: Desktop = { category: '', quiet: false, idle: 0, playing: false };

export function usePresence(
  settings: Settings | null, send: (data: Record<string, unknown>) => void, active: boolean,
  onBreak: (text:string) => void,
) {
  const [desktop, setDesktop] = useState(off);
  const [rest, setRest] = useState(false);
  const workStart = useRef(Date.now());
  const lastInput = useRef(Date.now());
  const awareness = settings?.desktop_awareness;
  useEffect(() => {
    const wake = () => { lastInput.current = Date.now(); setRest(false); };
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);
    window.addEventListener('focus', wake);
    if (active) wake();
    const timer = window.setInterval(() => {
      const asleep = awareness ? desktop.idle >= 180 : Date.now()-lastInput.current > 180000;
      setRest(!active && asleep);
    }, 3000);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
      window.removeEventListener('focus', wake);
    };
  }, [active, awareness, desktop.idle]);
  useEffect(() => {
    if (!awareness) { setDesktop(off); return; }
    let cancelled = false, busy = false;
    let quiet: boolean | undefined;
    async function poll() {
      if (busy || cancelled) return;
      busy = true;
      try {
        const next = await invoke<Desktop>('desktop_context');
        if (cancelled) return;
        setDesktop(next);
        if (next.quiet !== quiet) {
          quiet = next.quiet;
          send({ type: 'desktop_quiet', quiet });
        }
        if (next.idle > 180 || !next.category || next.quiet) workStart.current = Date.now();
        if (settings?.proactivity_level === 'high' && Date.now()-workStart.current > 45*60000 &&
            !document.hidden && !active && !next.quiet) {
          workStart.current = Date.now();
          onBreak(next.category === 'code' ? 'Good point for a stretch between commits?' : 'You’ve been writing for a while. Rest your eyes?');
        }
      } catch { /* Opt-in hints are optional on unsupported hosts. */ }
      finally { busy = false; }
    }
    void poll();
    const timer = window.setInterval(poll, 12000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [settings, awareness, send, active, onBreak]);
  return { rest, desktop };
}

// A foreground-only shortcut. A missed release or loss of focus cancels capture.
export function usePushToTalk(session: VoiceSession, allowed: boolean) {
  const enabled = useRef(allowed);
  enabled.current = allowed;
  useEffect(() => {
    let held = false;
    const down = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open]') || event.code !== 'Space' || !event.ctrlKey || event.isComposing || event.repeat || held || !enabled.current) return;
      event.preventDefault();
      held = true;
      session.start(false);
    };
    const up = (event: KeyboardEvent) => {
      if (!held || (event.code !== 'Space' && event.key !== 'Control')) return;
      held = false;
      session.finish();
    };
    const cancel = () => { if (held) session.pause(); held = false; };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', cancel);
      cancel();
    };
  }, [session]);
}
