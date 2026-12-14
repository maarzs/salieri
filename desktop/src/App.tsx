import React, { useState, useEffect, useRef, useCallback, useMemo, useSyncExternalStore } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Mascot } from './components/Mascot';
import { SpeechBubble } from './components/SpeechBubble';
import { useCompanionWindow } from './hooks/useCompanionWindow';
import { ChatArea } from './components/ChatArea';
import { InputArea } from './components/InputArea';
import { VoiceCall } from './components/VoiceCall';
import { TitleBar } from './components/TitleBar';
import { SettingsPanel } from './components/SettingsPanel';
import { useBackend } from './hooks/useBackend';
import { Message, AppStatus, Settings, SettingsPatch, WSMessage, HistoryEntry } from './types';
import { listen } from '@tauri-apps/api/event';
import { VoiceSession } from './utils/voiceSession';
import { prepareAudio } from './utils/audio';
import { showNotification, requestNotificationPermission } from './utils/notifications';
import './styles/global.css';

export const App: React.FC = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [status, setStatus] = useState<AppStatus>('connecting');
  const [emotion, setEmotion] = useState<string>('neutral');
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [historyOffset, setHistoryOffset] = useState(0);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [isExpanded, setIsExpanded] = useState(false);
  const [bubbleMessage, setBubbleMessage] = useState<string | null>(null);
  const [bubbleVisible, setBubbleVisible] = useState(false);
  const [selectedCharacter, setSelectedCharacter] = useState<'male' | 'female'>('female');
  const [draft, setDraft] = useState('');
  const streamKey = useRef<string | null>(null);
  const scrollHeight = useRef(0);

  const { connectionState, send, onMessage } = useBackend();
  const isConnected = connectionState === 'connected';
  const session = useMemo(() => new VoiceSession(send), [send]);
  const voice = useSyncExternalStore(session.subscribe, session.snapshot);
  const isVoiceCall = voice.call;
  const isSpeaking = voice.phase === 'speaking';
  const isRecording = voice.phase === 'listening';
  const voiceBusy = !['ready', 'paused', 'speaking'].includes(voice.phase);
  const avatarStatus = isRecording ? 'listening' : voice.phase === 'transcribing' ? 'working' : status;
  const inputDisabled = status === 'thinking' || status === 'working' || voiceBusy || !isConnected;
  const speechLevel = voice.speechLevel;
  useEffect(() => {
    const suspend = () => { if (document.hidden) session.suspend(); };
    document.addEventListener('visibilitychange', suspend);
    const unlisten = listen('suspend-voice', session.suspend);
    return () => {
      document.removeEventListener('visibilitychange', suspend);
      unlisten.then(fn => fn());
      session.reset();
    };
  }, [session]);

  // Return to a resting face after a reaction, without cutting off playback.
  useEffect(() => {
    if (isSpeaking || emotion === 'neutral') return;
    const timer = setTimeout(() => setEmotion('neutral'), 8500);
    return () => clearTimeout(timer);
  }, [emotion, isSpeaking, bubbleMessage]);

  const showBubble = useCallback((text: string) => {
    setBubbleMessage(text);
    setBubbleVisible(true);
  }, []);

  const dismissBubble = useCallback(() => setBubbleVisible(false), []);

  // Global error handlers for unhandled promise rejections
  useEffect(() => {
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      console.error('[App] Unhandled promise rejection:', event.reason);
      event.preventDefault();
    };
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => window.removeEventListener('unhandledrejection', onUnhandledRejection);
  }, []);

  useEffect(() => {
    onMessage((data: Record<string, unknown>) => {
      const msg = data as unknown as WSMessage;
      if (!session.receive(msg)) return;
      switch (msg.type) {
        case 'chat_response': {
          const key = streamKey.current;
          streamKey.current = null;
          setHistoryOffset(n => n + 1);
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            const full = (msg.content ?? '') as string;
            if (last && last.id === key && full) {
              return [...prev.slice(0, -1), { ...last, content: full }];
            }
            if (!full) return prev;
            return [
              ...prev,
              {
                id: Date.now().toString(),
                role: 'salieri',
                content: full,
                timestamp: Date.now(),
              },
            ];
          });
          setEmotion((msg.emotion as string) || 'neutral');
          setStatus('idle');
          if (msg.content) showBubble(msg.content as string);
          break;

        }
        case 'chat_stream': {
          if (msg.voice_turn && session.snapshot().call) break;
          const first = !streamKey.current;
          const key = streamKey.current ??= 'reply-' + Date.now();
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === 'salieri' && last.id === key) {
              return [
                ...prev.slice(0, -1),
                { ...last, content: last.content + (msg.content ?? '') },
              ];
            }
            return [
              ...prev,
              {
                id: key,
                role: 'salieri',
                content: (msg.content ?? '') as string,
                timestamp: Date.now(),
              },
            ];
          });
          setBubbleMessage((prev) => (first ? '' : prev ?? '') + ((msg.content ?? '') as string));
          setBubbleVisible(true);
          break;

        }
        case 'stream_end':
          setStatus('idle');
          break;

        case 'voice_paused':
          setStatus('idle');
          if (!session.snapshot().call) showBubble(msg.message || 'No speech detected.');
          break;

        case 'stt_result':
          setBubbleMessage(null);
          setStatus('thinking');
          setMessages((prev) => [
            ...prev,
            {
              id: Date.now().toString(),
              role: 'user',
              content: (msg.content ?? '') as string,
              timestamp: Date.now(),
            },
          ]);
          break;

        case 'error':
          streamKey.current = null;
          setIsSaving(false);
          setLoadingHistory(false);
          setTestResult({ ok: false, message: msg.message || 'Request failed' });
          showBubble(msg.message || 'Request failed');
          setMessages((prev) => [
            ...prev,
            {
              id: Date.now().toString(),
              role: 'system',
              content: 'Error: ' + (msg.message ?? 'Unknown error'),
              timestamp: Date.now(),
            },
          ]);
          setStatus('idle');
          break;

        case 'status':
          if (msg.status === 'transcribing') setStatus('working');
          else if (msg.status) setStatus(msg.status as AppStatus);
          break;

        case 'settings':
        case 'settings_saved': {
          const values = msg.settings as Settings;
          setSettings(values);
          setSelectedCharacter(values.mascot_character);
          setIsSaving(false);
          if (msg.saved || msg.type === 'settings_saved') {
            setTestResult({ ok: true, message: 'Settings saved' });
          } else if (values.first_run) {
            setShowSettings(true);
          }
          break;
        }
        case 'models': {
          const list = msg.models ?? [];
          setModels(list);
          setTestResult({ ok: list.length > 0, message: list.length
            ? list.length + ' models loaded. Choose one in Model ID.'
            : msg.message || 'No models returned. Enter the model ID manually.' });
          break;
        }

        case 'test_result':
          setTestResult({
            ok: msg.ok as boolean,
            message: (msg.message ?? '') as string,
          });
          break;

        case 'history': {
          const entries = (msg.history ?? []) as HistoryEntry[];
          const loaded: Message[] = [];
          for (const entry of entries) {
            loaded.push({
              id: 'h-u-' + entry.id,
              role: 'user',
              content: entry.user_message,
              timestamp: entry.timestamp,
            });
            loaded.push({
              id: 'h-s-' + entry.id,
              role: 'salieri',
              content: entry.response,
              timestamp: entry.timestamp,
            });
          }
          const offset = (data.offset as number) ?? 0;
          setHistoryOffset(offset + entries.length);
          if (offset > 0) {
            scrollHeight.current = messagesEndRef.current?.parentElement?.scrollHeight ?? 0;
            setMessages((prev) => [...loaded, ...prev]);
          } else {
            setMessages(loaded);
          }
          setHasMoreHistory((data.has_more as boolean) ?? false);
          setLoadingHistory(false);
          break;
        }

        case 'history_cleared':
          setMessages([]);
          setHasMoreHistory(false);
          setHistoryOffset(0);
          break;

        case 'agent_state': {
          const agentState = (data.state as string) ?? 'idle';
          setStatus(agentState as AppStatus);
          break;
        }

        case 'reminder_set':
          requestNotificationPermission();
          break;

        case 'reminder_fired': {
          const reminderMsg = (msg.reminder as any)?.message ?? 'Reminder';
          setMessages((prev) => [
            ...prev,
            {
              id: Date.now().toString(),
              role: 'system',
              content: '\u23F0 Reminder: ' + reminderMsg,
              timestamp: Date.now(),
            },
          ]);
          showBubble(reminderMsg);
          showNotification('Salieri Reminder', reminderMsg);
          break;
        }
      }
    });
  }, [onMessage, showBubble, session]);

  useEffect(() => {
    if (isConnected) {
      setStatus('idle');
      send({ type: 'get_settings' });
      send({ type: 'load_history', limit: 50 });

    } else {
      setStatus('connecting');
      setIsSaving(false);
      session.reset();
      streamKey.current = null;
    }
  }, [isConnected, send, session]);

  useEffect(() => {
    const node = messagesEndRef.current?.parentElement;
    if (node && scrollHeight.current) {
      node.scrollTop += node.scrollHeight - scrollHeight.current;
    } else {
      messagesEndRef.current?.scrollIntoView({ block: 'end' });
    }
    scrollHeight.current = 0;
  }, [messages, isExpanded, showSettings, isVoiceCall]);

  const hovering = useCompanionWindow(isExpanded || showSettings || isVoiceCall);

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      if (isVoiceCall) { session.end(); setStatus('idle'); dismissBubble(); return; }
      if (isRecording || voiceBusy || isSpeaking) { session.pause(); setStatus('idle'); return; }
      if (showSettings) setShowSettings(false);
      else if (isExpanded) setIsExpanded(false);
      else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [isExpanded, isVoiceCall, isRecording, voiceBusy, isSpeaking, session, showSettings, dismissBubble]);

  // Forward window focus/blur events to the Python backend's event bus.
  useEffect(() => {
    const unlistenFocus = getCurrentWindow().onFocusChanged(({ payload: focused }) => {
      send({ type: 'system_event', event: focused ? 'focus' : 'blur' });
    });
    return () => {
      unlistenFocus.then((fn) => fn());
    };
  }, [send]);

  const toggleExpand = () => {
    dismissBubble();
    setIsExpanded(value => !value);
  };

  const handleSendMessage = useCallback((text: string) => {
    session.suspend();
    prepareAudio();
    setMessages((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        role: 'user',
        content: text,
        timestamp: Date.now(),
      },
    ]);
    setStatus('thinking');
    setBubbleMessage(null);
    dismissBubble();
    send({ type: 'chat', content: text });
  }, [send, dismissBubble, session]);

  const handleVoiceRecord = () => {
    if (isRecording) session.finish();
    else {
      dismissBubble();
      setBubbleMessage(null);
      session.start();
    }
  };

  const cancelVoice = () => {
    session.pause();
    streamKey.current = null;
    setStatus('idle');
  };

  const handleSaveSettings = useCallback((patch: SettingsPatch) => {
    setIsSaving(true);
    setTestResult(null);
    send({ type: 'update_settings', settings: patch });
  }, [send]);

  const handleRefreshModels = (patch: SettingsPatch) => {
    setTestResult({ ok: true, message: 'Loading models...' });
    send({ type: 'list_models', settings: patch });
  };

  const handleTestConnection = (patch: SettingsPatch) => {
    setTestResult({ ok: true, message: 'Testing...' });
    send({ type: 'test_connection', settings: patch });
  };

  const handleOpenSettings = () => {
    session.suspend();
    setShowSettings(true);
    setTestResult(null);
    setModels([]);
  };

  const loadMoreHistory = useCallback(() => {
    if (loadingHistory || !hasMoreHistory) return;
    setLoadingHistory(true);
    send({ type: 'load_history', limit: 50, offset: historyOffset });
  }, [loadingHistory, hasMoreHistory, historyOffset, send]);

  const handleClearHistory = useCallback(() => {
    send({ type: 'clear_history' });
  }, [send]);

  if (showSettings) {
    return (
      <div className="app-container app-container--expanded">
        <TitleBar onSuspend={session.suspend} onBack={() => setShowSettings(false)} />
        <SettingsPanel
          settings={settings}
          models={models}
          testResult={testResult}
          isSaving={isSaving}
          selectedCharacter={selectedCharacter}
          onSave={handleSaveSettings}
          onRefreshModels={handleRefreshModels}
          onTest={handleTestConnection}
        />
      </div>
    );
  }

  if (isVoiceCall) {
    return (
      <div className="app-container app-container--expanded">
        <VoiceCall
          character={selectedCharacter}
          emotion={emotion}
          voice={voice}
          session={session}
          onPause={cancelVoice}
          ttsEnabled={!!settings?.tts_enabled}
          onEnd={() => { session.end(); streamKey.current = null; setStatus('idle'); dismissBubble(); }}
        />
      </div>
    );
  }

  if (isExpanded) {
    return (
      <div className="app-container app-container--expanded">
        <TitleBar onSuspend={session.suspend} model={isConnected ? settings?.model : 'Reconnecting...'} onBack={toggleExpand}
          onOpenSettings={handleOpenSettings} onClearHistory={handleClearHistory} />
        <ChatArea
          connected={isConnected}
          messages={messages}
          messagesEndRef={messagesEndRef}
          isThinking={status === 'thinking'}
          hasMore={hasMoreHistory}
          loadingMore={loadingHistory}
          onLoadMore={loadMoreHistory}
        />
        <Mascot
          character={selectedCharacter}
          emotion={emotion}
          isSpeaking={isSpeaking}
          speechLevel={speechLevel} status={avatarStatus}
          onClick={toggleExpand}
          size="small"
        />
        <InputArea
          draft={draft} onDraft={setDraft}
          onSend={handleSendMessage}
          onVoiceRecord={handleVoiceRecord}
          onVoiceCall={session.open}
          isRecording={isRecording}
          disabled={inputDisabled} voice={voice} onCancel={cancelVoice}
        />
      </div>
    );
  }

  return (
    <div className="app-container app-container--compact">
      <SpeechBubble
        message={bubbleMessage}
        isThinking={status === 'thinking' && !bubbleMessage}
        isVisible={bubbleVisible || status === 'thinking'}
        pending={status === 'thinking'}
        onDismiss={dismissBubble}
        onRead={toggleExpand}
      />
      <Mascot
        character={selectedCharacter}
        emotion={emotion}
        isSpeaking={isSpeaking}
        speechLevel={speechLevel} status={avatarStatus}
        onClick={toggleExpand}
      />
      <InputArea
        draft={draft} onDraft={setDraft} visible={hovering}
        onSend={handleSendMessage}
        onVoiceRecord={handleVoiceRecord}
        onOpenSettings={handleOpenSettings}
        onToggleChat={toggleExpand}
        disabled={inputDisabled} voice={voice} onCancel={cancelVoice}
        isRecording={isRecording}
      />
    </div>
  );
};
