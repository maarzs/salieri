import React from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { PetIcon } from './PetIcon';
import { Icon } from './Icon';

interface TitleBarProps {
  model?: string;
  characterName?: string;
  profiles?: { name: string; model: string }[];
  disabled?: boolean;
  onSwitch?: (name:string)=>void;
  onSuspend: () => void;
  onBack: () => void;
  onOpenSettings?: () => void;
  portrait?: React.ReactNode;
  status?: string;
  onCompanion?: () => void;
}

export function TitleBar({ profiles, disabled, onSwitch, model, characterName, onSuspend, onBack, onOpenSettings, portrait, status, onCompanion }: TitleBarProps) {
  const title = onOpenSettings ? (characterName || 'Salieri') : 'Settings';
  const backLabel = onOpenSettings ? 'Back to character' : 'Close settings';
  return (
    <header className="title-bar" data-tauri-drag-region>
      <button className="title-bar__btn" onClick={onBack} title={backLabel} aria-label={backLabel}>
        <Icon name={onOpenSettings ? 'collapse' : 'back'} />
      </button>
      {portrait && <div className="companion-portrait">{portrait}</div>}
      <div className="title-bar__label" data-tauri-drag-region>
        {onCompanion ? <button className="companion-open" onClick={onCompanion} aria-label="Open companion" title="Feed, play and dress up">
          <span>{title}</span><PetIcon name="paw" size={15}/></button> :
          <span className="title-bar__name" data-tauri-drag-region>{title}</span>}
        {status ? <small className="live-status" role="status" title={status}>{status}</small> : profiles && profiles.length > 1 ? <select className="quick-model" aria-label="Switch profile" value={profiles[0].name}
          disabled={disabled} onChange={e=>onSwitch?.(e.target.value)}>
          {profiles.map(p=><option key={p.name} value={p.name}>{p.name} · {p.model}</option>)}
        </select> : model && <small data-tauri-drag-region title={model}>{model}</small>}
      </div>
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
