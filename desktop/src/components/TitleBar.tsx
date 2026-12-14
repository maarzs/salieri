import React from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Icon } from './Icon';

interface TitleBarProps {
  model?: string;
  onSuspend: () => void;
  onBack: () => void;
  onOpenSettings?: () => void;
  onClearHistory?: () => void;
}

export function TitleBar({ model, onSuspend, onBack, onOpenSettings, onClearHistory }: TitleBarProps) {
  const backLabel = onOpenSettings ? 'Back to character' : 'Close settings';
  return (
    <header className="title-bar" data-tauri-drag-region>
      <button className="title-bar__btn" onClick={onBack} title={backLabel} aria-label={backLabel}>
        <Icon name={onOpenSettings ? 'collapse' : 'back'} />
      </button>
      <div className="title-bar__label" data-tauri-drag-region>
        {onOpenSettings ? 'Salieri' : 'Settings'}
        {model && <small data-tauri-drag-region title={model}>{model}</small>}
      </div>
      {onClearHistory && <button className="title-bar__btn" aria-label="Clear chat" title="Clear chat"
        onClick={() => { if (window.confirm('Clear all conversation history?')) onClearHistory(); }}>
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
