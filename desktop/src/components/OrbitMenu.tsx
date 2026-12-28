import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Icon } from './Icon';
import './orbitMenu.css';

export type OrbitAction = 'chat' | 'pocket' | 'room' | 'focus' | 'garden' | 'settings' | 'care' | 'checkins';

type OrbitItem = {
  id: OrbitAction;
  label: string;
  icon: Parameters<typeof Icon>[0]['name'];
};

const ITEMS: OrbitItem[] = [
  { id: 'care', label: 'Care', icon:'heart' },
  { id: 'pocket', label: 'Pocket', icon: 'bookmark' },
  { id: 'room', label: 'Room', icon: 'photo' },
  { id: 'chat', label: 'Chat', icon: 'chat' },
  { id: 'focus', label: 'Focus', icon: 'timer' },
  { id: 'garden', label: 'Garden', icon: 'sun' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
  { id: 'checkins', label: 'Check-ins', icon: 'pen' },
];

export function OrbitMenu({
  choose,
  dismiss,
  working,
}: {
  choose: (id: OrbitAction) => void;
  dismiss: () => void;
  working: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [activeIndex,setActiveIndex] = useState(0);

  const focusButton = useCallback((index: number) => {
    if (!ITEMS[index]) return;
    buttonRefs.current[index]?.focus();
  }, []);

  useEffect(() => {
    if (!working) focusButton(0);
  }, [focusButton, working]);

  useEffect(() => {
    const handlePointer = (event: PointerEvent) => {
      if (root.current && event.target instanceof Node && !root.current.contains(event.target)) {
        dismiss();
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        event.stopPropagation();
        root.current?.parentElement?.querySelector<HTMLElement>('.mascot[role=button]')?.focus();
        dismiss();
      }
    };
    window.addEventListener('blur',dismiss);
    document.addEventListener('pointerdown', handlePointer, true);
    document.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('blur',dismiss);
      document.removeEventListener('pointerdown', handlePointer, true);
      document.removeEventListener('keydown', handleKey);
    };
  }, [dismiss]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if(event.key==='Tab'){dismiss();return;}
    const { key } = event;
    let next = activeIndex;
    if (key === 'ArrowRight' || key === 'ArrowDown') next = (next + 1) % ITEMS.length;
    else if (key === 'ArrowLeft' || key === 'ArrowUp') next = (next - 1 + ITEMS.length) % ITEMS.length;
    else if (key === 'Home') next = 0;
    else if (key === 'End') next = ITEMS.length - 1;
    else return;
    event.preventDefault();
    focusButton(next);
  };

  const handleSelect = (item: OrbitItem) => {
    if (working) return;
    choose(item.id);
  };

  return (
    <div
      ref={root}
      className="orbit-menu"
      role="menu"
      aria-label="Companion menu"
      aria-busy={working || undefined}
      onKeyDown={handleKeyDown}
    >
      {ITEMS.map((item, index) => (
        <button
          key={item.id}
          ref={(element) => {
            buttonRefs.current[index] = element;
          }}
          type="button"
          className={`orbit-menu__item orbit-menu__item--${item.id}`}
          role="menuitem"
          aria-label={item.label}
          title={item.label}
          tabIndex={index === activeIndex ? 0 : -1}
          disabled={working}
          onFocus={() => {
            setActiveIndex(index);
          }}
          onClick={() => handleSelect(item)}
        >
          <span className="orbit-menu__glyph" aria-hidden="true">
            <Icon name={item.icon} size={22} />
          </span>
          <span className="orbit-menu__label">{item.label}</span>
        </button>
      ))}
    </div>
  );
}
