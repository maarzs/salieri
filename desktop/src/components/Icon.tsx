import React from 'react';

const paths = {
  mic: 'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z M5 11v1a7 7 0 0 0 14 0v-1 M12 19v3',
  stop: 'M6 6h12v12H6z',
  send: 'M12 20V4m-7 7 7-7 7 7',
  chat: 'M20.5 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.96L3 20.5l1.5-5A8.5 8.5 0 1 1 20.5 11.5Z M9 10h6m-6 4h4',
  settings: 'M3 7h4m4 0h10M3 17h10m4 0h4 M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  phone: 'M7 3H4a1 1 0 0 0-1 1c0 9 8 17 17 17a1 1 0 0 0 1-1v-3l-5-2-2 2a15 15 0 0 1-7-7l2-2z',
  minimize: 'M5 12h14',
  close: 'M6 6l12 12M6 18 18 6',
  back: 'M20 12H4m7 7-7-7 7-7',
  clear: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  collapse: 'm5 9 7 7 7-7',
};

export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}
