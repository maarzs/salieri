import { useSyncExternalStore } from 'react';

export type CharacterStyle = '3d' | '2d';

export const CHARACTER_STYLE_KEY = 'salieri.character.style';
const listeners = new Set<() => void>();

function read(): CharacterStyle {
  try {
    return localStorage.getItem(CHARACTER_STYLE_KEY) === '2d' ? '2d' : '3d';
  } catch {
    return '3d';
  }
}

let style: CharacterStyle = read();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setCharacterStyle(next: CharacterStyle) {
  const value: CharacterStyle = next === '2d' ? '2d' : '3d';
  try {
    localStorage.setItem(CHARACTER_STYLE_KEY, value);
  } catch {
    // Storage may be unavailable; still update the in-memory preference.
  }
  if (value === style) return;
  style = value;
  listeners.forEach(listener => listener());
}

export function useCharacterStyle(): CharacterStyle {
  return useSyncExternalStore(subscribe, () => style, () => style);
}
