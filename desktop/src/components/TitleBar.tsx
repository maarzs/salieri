import React from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Icon } from './Icon';

interface TitleBarProps {
  model?: string;
  profiles?: { name: string; model: string }[];
  disabled?: boolean;
  onSwitch?: (name:string)=>void;
  onSuspend: () => void;
  onBack: () => void;
  onOpenSettings?: () => void;
  onClearHistory?: () => void;
}

export function TitleBar({ profiles, disabled, onSwitch, model, onSuspend, onBack, onOpenSettings, onClearHistory }: TitleBarProps) {
  const backLabel = onOpenSettings ? 'Back to character' : 'Close settings';
  return (
    <header className="title-bar" data-tauri-drag-region>
      <button className="title-bar__btn" onClick={onBack} title={backLabel} aria-label={backLabel}>
        <Icon name={onOpenSettings ? 'collapse' : 'back'} />
      </button>
      <div className="title-bar__label" data-tauri-drag-region>
        {onOpenSettings ? 'Salieri' : 'Settings'}
        {profiles && profiles.length > 1 ? <select className="quick-model" aria-label="Switch profile" value={profiles[0].name}
          disabled={disabled} onChange={e=>onSwitch?.(e.target.value)}>
          {profiles.map(p=><option key={p.name} value={p.name}>{p.name} · {p.model}</option>)}
        </select> : model && <small data-tauri-drag-region title={model}>{model}</small>}
      </div>
      {onClearHistory && <button className="title-bar__btn" aria-label="Clear chat" title="Clear chat"
        onClick={() => { if (window.confirm('Clear the messages in this conversation?')) onClearHistory(); }}>
        <Icon name="clear" size={16} />
      </button>}
      {onOpenSettings && <button className="title-bar__btn" onClick={onOpenSettings} aria-label="Settings" title="Settings">
        <Icon name="settings" />
      </button>}
      <button className="title-bar__btn" onClick={() => { onSuspend(); void getCurrentWindow().minimize(); }} aria-label="Minimize" title="Minimize">
        <Icon name="minimize" />
      </button>
      <button className="title-bar__btn" onClick={() => { onSuspend(); void getCurrentWindow().hide(); }} aria-label="Hide to tray" title="Hide to tray">
        <Icon name="close" />
      </button>
    </header>
  );
}
