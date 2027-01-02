import {AlertActions} from './components/ChatChoices';
import {ImageDrafts} from './utils/imageDrafts';
import {Icon} from './components/Icon';
import {prepareImage} from './components/Attachment';
import {resolveChatter} from './utils/puff';
import {OrbitMenu, type OrbitAction} from './components/OrbitMenu';
import {Pocket} from './components/Pocket';
import {isCheckInRequest} from './utils/checkIns';
import {useCheckIns,CheckBubble,CheckIns} from './components/CheckIns';
import {usePocket} from './hooks/usePocket';
import {useChatDrafts} from './hooks/useChatDrafts';
import { playCue, primeSfx, setSfxCharacter, setSfxMuted } from './utils/sfx';
import { focusGesture } from './utils/companionLife';
import { PackContext, useActivePack, usePackSkin } from './utils/packStore';
import { ClipboardTools } from './components/ClipboardTools';
import { PetPanel } from './components/PetPanel';
import { version } from '../package.json';
import { useRoaming } from './hooks/useRoaming';
import { useSoundscape } from './hooks/useSoundscape';
import { usePet } from './hooks/usePet';
import { focusCommand, type FocusCommand } from './utils/focusCommand';
import { parsePetCommand, type PetCommand } from './utils/petCommands';
import { decodeDesktop } from './utils/desktopAction';
import React, { useState, useEffect, useRef, useCallback, useMemo, useSyncExternalStore } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { enableShortcuts } from './components/DesktopSettings';
import { Organizer, type Board } from './components/Organizer';
import { Mascot } from './components/Mascot';
import { SpeechBubble } from './components/SpeechBubble';
import { useCompanionWindow } from './hooks/useCompanionWindow';
import { ChatArea } from './components/ChatArea';
import { InputArea } from './components/InputArea';
import { VoiceCall } from './components/VoiceCall';
import { Timers, type Timer } from './components/Timers';
import { FocusControl } from './components/FocusControl';
import { advance, beginFocus, startPlan, clock as focusClock, toggleFocus, remaining, restore, storageKey, todayStats, type Focus } from './utils/focus';
import { TitleBar } from './components/TitleBar';
import { SettingsPanel } from './components/SettingsPanel';
import { useBackend } from './hooks/useBackend';
import { Message, AppStatus, Settings, SettingsPatch, WSMessage, HistoryEntry } from './types';
import { listen } from '@tauri-apps/api/event';
import { usePresence, usePushToTalk } from './hooks/usePresence';
import type { MemoryData, MemorySend } from './components/MemoryPanel';
import type { Usage, PerformanceKind } from './types';
import { VoiceSession } from './utils/voiceSession';
import { prepareAudio } from './utils/audio';
import { showNotification, requestNotificationPermission } from './utils/notifications';
import './styles/global.css';
import './styles/conversation.css';

export const App: React.FC = () => {
  const [clip,setClip]=useState<string|null>(null);
  const toolRequest=useRef<{id:string;resolve:(text:string)=>void;reject:(e:Error)=>void;timer:number}>();
  const endTool=useCallback((error?:string,text='')=>{
    const req=toolRequest.current;
    if (!req) return;
    toolRequest.current=undefined;
    clearTimeout(req.timer);
    if(error) req.reject(new Error(error)); else req.resolve(text);
  },[]);
  const planMessage=useRef<import('./components/PlanMessage').Capture>(null);
  const plannerOpen=useRef<()=>void>(null);
  const runDesktop=useRef<(packet:unknown)=>string>();
  const directVoice=useRef<(text:string)=>{message?:string;saved?:boolean}|undefined>();
  const [actions,setActions] = useState(false);
  const [board, setBoard] = useState<Board>();
  const [clock, setClock] = useState(Date.now);
  const checks=useCheckIns(clock);
  const [tray,setTray]=useState<'pocket'|'checkins'>();
  const [orbit,setOrbit]=useState(false);
  useEffect(()=>{if(orbit)playCue('open');},[orbit]);
  // Keep unsent text in this window only, never in history or model context.
  const {chatId,drafts,draft,setDraft,selectChat,recovery}=useChatDrafts();
  const [reading,setReading] = useState(false);
  const readId=useRef<string>();
  const [readError,setReadError]=useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [status, setStatus] = useState<AppStatus>('connecting');
  const [emotion, setEmotion] = useState<string>('neutral');
  const [jumpStudio,setJumpStudio]=useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const firstSetup=useRef(false);
  const [readingHistory,setReadingHistory]=useState(false);
  const [showHint,setShowHint]=useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [,refreshImages]=React.useReducer((v:number)=>v+1,0);
  const imageScope=settings && !settings.local_only
    ? JSON.stringify([settings.provider,settings.base_url,settings.profile_name,settings.model]) : '';
  const images=React.useMemo(()=>new ImageDrafts(refreshImages),[imageScope]);
  const imageDraft=images.read(chatId);
  const [inputs, setInputs] = useState<string[]>();
  const hour = new Date().getHours();
  const now = new Date(clock);
  const hm = now.toTimeString().slice(0,5);
  const start = settings?.quiet_start, end = settings?.quiet_end;
  const sleep = (settings?.sleep_until || 0)*1000 > clock;
  const quiet = sleep || !!(start && end && (start < end ? start <= hm && hm < end : start !== end && (start <= hm || hm < end)));
  const [models, setModels] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [historyOffset, setHistoryOffset] = useState(0);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [isExpanded, setIsExpanded] = useState(false);
  const [bubbleMessage, setBubbleMessage] = useState<string | null>(null);
  const [alertId,setAlertId]=useState<number>();
  const [bubbleVisible, setBubbleVisible] = useState(false);
  const [selectedCharacter, setSelectedCharacter] = useState<'male' | 'female'>('female');
  React.useLayoutEffect(()=>setSfxCharacter(selectedCharacter),[selectedCharacter]);
  const [memory, setMemory] = useState<MemoryData>({ facts: [] });
  const [memoryLine, setMemoryLine] = useState('');
  const pendingNote = useRef(false);
  useEffect(() => {
    if (!memoryLine) return;
    const timer = setTimeout(() => setMemoryLine(''), 3500);
    return () => clearTimeout(timer);
  }, [memoryLine]);
  const [usage, setUsage] = useState<Usage>();
  const [preview, setPreview] = useState<Settings['theme']>();
  const [timers, setTimers] = useState<Timer[]>([]);
  const [log,setLog] = useState(()=>{
    try { return restore(localStorage.getItem(storageKey),Date.now()); }
    catch { return restore(null,Date.now()); }
  });
  const focus = log.active;
  const setFocus = useCallback((active:Focus|null)=>setLog(prev=>({...prev,active})),[]);
  const stats = todayStats(log,clock);
  const linkedTask = board?.tasks.find(t=>t.id===focus?.taskId);
  useEffect(()=>{
    try {localStorage.setItem(storageKey,JSON.stringify(log));}
    catch {setMemoryLine('Could not save focus progress on this device.');}
  },[log]);
  const concentrating = !!focus && focus.phase === 'focus' && !focus.paused;
  const [mood, setMood] = useState('neutral');
  const [pokeLine, setPokeLine] = useState('');
  const streamKey = useRef<string | null>(null);
  const scrollHeight = useRef(0);

  const { connectionState, serverVersion, lastPong, send, onMessage } = useBackend();
  const series = version.split('.').slice(0,2).join('.');
  const mismatch = connectionState === 'connected' && !!serverVersion && !serverVersion.startsWith(series+'.');
  const cancelTimer = (id:number) => send({type:'cancel_reminder', query:String(id)});
  const isConnected = connectionState === 'connected' && !mismatch;
  const localDate = now.toDateString();
  useEffect(()=>{
    if (isConnected && board?.today && new Date(board.today+'T12:00:00').toDateString()!==localDate)
      send({type:'organizer'});
  },[isConnected,board?.today,localDate,send]);
  const session = useMemo(() => new VoiceSession(send), [send]);
  const voice = useSyncExternalStore(session.subscribe, session.snapshot);
  const isVoiceCall = voice.call;
  const isSpeaking = voice.phase === 'speaking';
  const [gestureShow,setGestureShow]=useState<{kind:PerformanceKind}>();
  const show=voice.performance ?? gestureShow?.kind;
  const moveRequest=useRef<(trip:'closer'|'away')=>void>(()=>{});
  useEffect(()=>{
    if(!gestureShow)return;
    const id=setTimeout(()=>setGestureShow(undefined),gestureShow.kind==='spin'?2050:gestureShow.kind==='bow'?2600:4100);
    return ()=>clearTimeout(id);
  },[gestureShow]);
  const isRecording = voice.phase === 'listening';
  const voiceBusy = !['ready', 'paused', 'speaking'].includes(voice.phase);

  const inputDisabled = reading || isSaving || status === 'thinking' || status === 'working' || voiceBusy || !isConnected;
  const speechLevel = voice.speechLevel;
  const suspendVoice=useCallback(()=>{
    if(readId.current){
      send({type:'cancel_read',read_id:readId.current});
      readId.current=undefined;
      setReading(false);
    }
    session.suspend();
  },[session,send]);
  useEffect(() => {
    const suspend = () => { if (document.hidden) suspendVoice(); };
    document.addEventListener('visibilitychange', suspend);
    const unlisten = listen('suspend-voice', suspendVoice);
    return () => {
      document.removeEventListener('visibilitychange', suspend);
      unlisten.then(fn => fn());
      session.reset();
    };
  }, [session,suspendVoice]);

  // Return to a resting face after a reaction, without cutting off playback.
  useEffect(() => {
    if (isSpeaking || emotion === 'neutral') return;
    const timer = setTimeout(() => setEmotion('neutral'), 8500);
    return () => clearTimeout(timer);
  }, [emotion, isSpeaking, bubbleMessage]);

  const showBubble = useCallback((text: string) => {
    setAlertId(undefined);
    setBubbleMessage(text);
    setBubbleVisible(true);
  }, []);

  const dismissBubble = useCallback(() => {setBubbleVisible(false);setShowHint(false);}, []);
  useEffect(()=>{
    const tick = setInterval(()=>setClock(Date.now()),10000);
    enableShortcuts().catch(e=>setMemoryLine(String(e)));
    return ()=>clearInterval(tick);
  },[]);
  const { rest, desktop } = usePresence(settings, send,
    isVoiceCall || voiceBusy || isSpeaking || status === 'thinking' || showSettings || !!draft || (bubbleVisible && !isExpanded) || concentrating || quiet, showBubble);
  const silenceEffects = quiet || desktop.quiet || isVoiceCall || voiceBusy || isSpeaking || reading;
  React.useLayoutEffect(() => {
    const sync = () => setSfxMuted(silenceEffects || document.hidden);
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      setSfxMuted(true);
    };
  }, [silenceEffects]);
  useEffect(() => {
    window.addEventListener('pointerdown', primeSfx, true);
    window.addEventListener('keydown', primeSfx, true);
    return () => {
      window.removeEventListener('pointerdown', primeSfx, true);
      window.removeEventListener('keydown', primeSfx, true);
    };
  }, []);
  const card = settings?.card_library?.cards[settings.card_library.active];
  const loaded=useActivePack(settings?.pack_id);
  const pack=loaded?.pack;
  usePackSkin(pack);
  const displayName = card?.name || pack?.name || 'Salieri';
  const companion = usePet(selectedCharacter === 'male', board,
    !tray && !orbit && !isExpanded && !showSettings && !isVoiceCall && !voiceBusy && !isSpeaking && !quiet && !desktop.quiet &&
    !concentrating && !draft && !bubbleVisible && !rest && status === 'idle' && settings?.motion !== 'still', card, pack, log.blocks.at(-1)?.end,concentrating,settings?.tts_language,settings?.tts_engine==='puff');
  const [roomPreview,previewRoom]=useState(false);
  useSoundscape(companion.home.scene,(roomPreview || concentrating) && !silenceEffects && !showSettings && !rest && !desktop.playing);
  const {dispatch: petAction, setOpen: setPetOpen, gesture} = companion;
  const previousPhase = useRef(voice.phase);
  useEffect(()=>{
    if (previousPhase.current==='speaking' && (voice.phase==='starting' || voice.phase==='listening'))
      gesture('attend');
    previousPhase.current=voice.phase;
  },[voice.phase,gesture]);
  const previousWork = useRef(-1);
  useEffect(()=>{
    if (!concentrating || !focus) { previousWork.current=-1; return; }
    const left=remaining(focus,Date.now());
    const elapsed=focus.duration-left;
    const moment=focusGesture(previousWork.current,elapsed,left);
    previousWork.current=elapsed;
    if (moment && companion.home.work && !companion.open && !isExpanded && !tray && !orbit &&
        !showSettings && !silenceEffects && !rest && !draft && !bubbleVisible &&
        status==='idle' && settings?.motion!=='still') gesture(moment);
  },[clock,concentrating,focus,companion.home.work,companion.open,isExpanded,tray,orbit,
    showSettings,silenceEffects,rest,draft,bubbleVisible,status,settings?.motion,gesture]);
  const [initialPage,setInitialPage]=useState('Care');
  const openCompanion = useCallback(() => {
    setInitialPage('Care');
    dismissBubble();
    setPetOpen(true);
  }, [dismissBubble, setPetOpen]);
  const quietRef = useRef(false);
  quietRef.current = quiet || desktop.quiet || concentrating || companion.open;
  const lastIdle = useRef(0);
  const wasResting = useRef(false);
  useEffect(()=>{
    // Desktop awareness samples Windows every 12 s. Otherwise only react
    // to waking this app, without asking Windows what the user was doing.
    const returned = settings?.desktop_awareness
      ? lastIdle.current >= 300 && desktop.idle < 15
      : wasResting.current && !rest;
    lastIdle.current = desktop.idle;
    wasResting.current = rest;
    if (!returned || quietRef.current || isVoiceCall || voiceBusy || isSpeaking || status!=='idle' ||
        showSettings || tray || orbit || draft || bubbleVisible || companion.pet.mode==='assistant') return;
    gesture('welcome');
    if (settings?.desktop_awareness && settings.proactivity_level!=='off') {
      setEmotion('happy');
      setPokeLine('Welcome back. Ready to pick up where we left off?');
    }
  },[desktop.idle,rest,isVoiceCall,voiceBusy,isSpeaking,status,showSettings,settings?.desktop_awareness,
    settings?.proactivity_level,companion.pet.mode,tray,orbit,draft,bubbleVisible,gesture]);
  useEffect(() => {
    if (isConnected) send({type:'focus_mode', active:concentrating});
  }, [isConnected, send, concentrating]);
  useEffect(() => {
    if (!focus || focus.paused) return;
    const timer = setTimeout(() => {
      const done = focus.phase === 'break';
      const time = Date.now();
      if (!done && time >= focus.end) {
        const minutes = focus.duration / 60000;
        const stars = minutes >= 50 ? 45 : Math.max(1, Math.round(minutes * .8));
        petAction({type:'reward', id:'focus-'+focus.end, stars});
      }
      setLog(prev=>advance(prev,time));
      setClock(time);
      if (quiet || desktop.quiet || isVoiceCall || Date.now()-focus.end>30000) return;
      const line = done ? (focus.plan && focus.round ? focus.round<focus.plan.rounds
        ? 'Ready for round '+(focus.round+1)+'? Tap play when you are.'
        : 'All rounds finished. Nicely done!' : 'Break’s over. Ready for another round?') :
        linkedTask && !linkedTask.done ? 'Time for a break. Finished “'+linkedTask.title.slice(0,65)+'”? Check it off in Planner.' :
        'Good work. Take a '+(focus.plan?.rest??5)+'-minute break.';
      setEmotion('happy');
      setPokeLine(line);
      if (!isExpanded && !showSettings && !isSpeaking) showBubble(line);
    }, remaining(focus, Date.now()) + 10);
    return () => clearTimeout(timer);
  }, [focus, linkedTask, petAction, quiet, desktop.quiet, isVoiceCall, isExpanded, showSettings, isSpeaking, showBubble]);
  const avatarStatus = isRecording ? 'listening' : voice.phase === 'transcribing' ? 'working'
    : (sleep || rest) && status === 'idle' ? 'sleeping'
    : status === 'idle' && (concentrating || (desktop.category && !desktop.quiet && now.getSeconds() < 12)) ? 'reading'
    : desktop.playing && !desktop.quiet && status === 'idle' ? 'music' : status;
  usePushToTalk(session, clip===null && !inputDisabled && !showSettings && !companion.open && !isVoiceCall);
  const canTalk = useRef(false);
  canTalk.current = clip===null && !inputDisabled && !showSettings && !companion.open && !isVoiceCall;
  useEffect(()=>{
    let held = false;
    const subscription = listen<boolean>('global-talk', ({payload})=>{
      if (!payload) {
        if (held) session.finish();
        held = false;
      } else if (!held && canTalk.current && !document.querySelector('dialog[open]')) {
        held = true;
        session.start(false);
      }
    });
    return ()=>{subscription.then(unlisten=>unlisten());};
  },[session]);
  const sendMemory: MemorySend = (type, id_memory, content) => {
    setMemory(prev => ({ facts: prev.facts, busy: true }));
    send({ type, id_memory, content });
  };
  const theme = (showSettings && preview) || settings?.theme || 'forest';
  useEffect(() => {
    document.documentElement.dataset.theme = theme === 'character'
      ? selectedCharacter === 'male' ? 'twilight' : 'rose' : theme;
  }, [theme, selectedCharacter]);
  useEffect(() => {
    if (mood === 'neutral') return;
    const timer = setTimeout(() => setMood('neutral'), 4*3600000);
    return () => clearTimeout(timer);
  }, [mood]);
  const wave=()=>{
    if(voiceBusy || isSpeaking || status==='thinking') return;
    const line=petAction({type:'play',activity:'wave'});
    if(isExpanded) setPokeLine(line); else showBubble(line);
  };
  const pat = () => {
    const line = petAction({type:'play',activity:'pat'});
    if (isExpanded) setPokeLine(line);
    else if (!isSpeaking && !voiceBusy) showBubble(line);
  };
  const reactToPoke = (streak: number) => {
    if (voiceBusy || isSpeaking || status === 'thinking') return;
    const reply = petAction({type:'play',activity:'poke'});
    const lines = selectedCharacter === 'male' ? ['Present.', 'Input received.', 'That was quite enough.']
      : ['Hm?', 'Yes, I’m right here.', 'Poke me again and it’s your turn to answer questions.'];
    const line = card ? reply : companion.reaction?.activity==='nap' ? 'Mmm… I’m awake. What did I miss?' : lines[Math.min(2, Math.max(streak-1, 0))];
    setPokeLine(line);
    setEmotion(streak > 2 ? 'concerned' : streak > 1 ? 'surprised' : 'happy');
    if (!isExpanded) showBubble(line);
  };
  useEffect(() => {
    if (!pokeLine) return;
    const timer = setTimeout(() => setPokeLine(''), 4000);
    return () => clearTimeout(timer);
  }, [pokeLine]);
  useEffect(() => {
    if (!isVoiceCall && voice.notice && voice.notice !== 'Microphone off' && !isExpanded) showBubble(voice.notice);
  }, [voice.notice, isVoiceCall, isExpanded, showBubble]);
  const faceEmotion = emotion === 'neutral' && avatarStatus === 'idle' && !sleep ? mood : emotion;
  const performing=voice.performance;
  const companionLabel = (performing && ({sing:'Singing',hum:'Humming',music:'Playing music',violin:'Playing violin',music_box:'Music box',dance:'Dancing'} as Record<string,string>)[performing])
    || memoryLine || pokeLine || (voice.notice && voice.notice !== 'Microphone off' ? voice.notice : '')
    || (isSpeaking ? 'Speaking' : isRecording ? 'Listening' : quiet ? 'Do not disturb' : concentrating ? linkedTask?.title || 'Focusing together' : rest ? 'Resting' : status === 'thinking' ? 'Thinking'
      : !isConnected ? 'Reconnecting…' : desktop.quiet ? 'Quiet mode' : desktop.playing ? 'Listening along'
      : '');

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
      if(data.read_id && data.read_id!==readId.current) return;
      if(data.type==='clipboard_result'){
        if(data.usage) setUsage(msg.usage);
        if(toolRequest.current && data.id===toolRequest.current.id)
          endTool(data.error as string | undefined, String(data.content||''));
        return;
      }
      resolveChatter(msg);
      if (!session.receive(msg)) return;
      if (msg.usage) setUsage(msg.usage);
      if (msg.mood) setMood(msg.mood);
      switch (msg.type) {
        case 'card_preview':
          window.dispatchEvent(new CustomEvent('card-preview',{detail:data}));
          break;
        case 'voice_tools':
          window.dispatchEvent(new CustomEvent('voice-tools',{detail:data}));
          break;
        case 'stt_draft':
          session.pause();
          setDraft(prev=>(prev+' '+(msg.content||'')).trim());
          setIsExpanded(true);
          window.requestAnimationFrame(()=>document.querySelector<HTMLTextAreaElement>('.message-editor textarea')?.focus());
          setMemoryLine('Review your transcript and press Enter to send.');
          setStatus('idle');
          break;
        case 'chat_library':
          if (!data.error && (data.action === 'switch' || data.action === 'create')) {
            selectChat(data.active);
            setBubbleVisible(false);
          }
          window.dispatchEvent(new CustomEvent('chat-library',{detail:data}));
          break;
        case 'organizer':
          setBoard(data.board as Board);
          send({type:'list_reminders'});
          if (data.error) setMemoryLine(String(data.error));
          else if (data.notice) setMemoryLine(String(data.notice));
          if (data.created_timer) requestNotificationPermission();
          if (data.completed) {
            setEmotion('happy');
            setPokeLine('Done! ' + data.completed);
          }
          break;
        case 'generation_stopped':
          streamKey.current=null;
          setReading(false);
          setStatus('idle');
          setMemoryLine('Stopped');
          break;
        case 'tts_done':
          if(data.read_id){
            readId.current=undefined;
            if(msg.audio_unavailable)setReadError('Could not read this text. Check the voice in Settings.');
          }
          setReading(false);
          if (msg.audio_unavailable && !msg.voice_turn) setMemoryLine('Voice unavailable. Test it in Settings.');

          break;
        case 'memories':
          if (pendingNote.current) { setMemoryLine('Saved in Memory'); pendingNote.current = false; }
          setMemory({facts: msg.memories ?? []});
          break;
        case 'memory_draft':
          setMemory(prev => ({facts: prev.facts, draft: msg.content}));
          break;
        case 'memory_error':
          if (pendingNote.current) { setMemoryLine(msg.message || 'Could not save'); pendingNote.current = false; }
          setMemory(prev => ({facts: prev.facts, error: msg.message}));
          break;
        case 'chat_response': {
          if(data.local === true && data.desktop_action) msg.content=runDesktop.current?.(data.desktop_action) ?? msg.content;
          const followup = msg.followup && {...msg.followup, expires: Date.now() + msg.followup.ttl};
          const key = streamKey.current;
          streamKey.current = null;
          setHistoryOffset(n => n + 1);
          setMessages((prev) => {
            const full = (msg.content ?? '') as string;
            if (key && full && prev.some(m=>m.id===key)) {
              return prev.map(m=>m.id===key ? {...m,content:full,source:msg.source,followup} : m);
            }
            if (!full) return prev;
            return [
              ...prev,
              {
                id: Date.now().toString(),
                role: 'salieri',
                content: full, source:msg.source, followup,
                timestamp: Date.now(),
              },
            ];
          });
          setEmotion((msg.emotion as string) || 'neutral');
          setStatus('idle');
          if (msg.content) showBubble(msg.content as string);
          if((msg.source==='local' || msg.source==='assisted') && msg.show){
            const kind=msg.show;
            if(kind==='closer'||kind==='away')moveRequest.current(kind);
            else if(kind==='joke'||kind==='tired'||kind==='bow'||kind==='spin')setGestureShow({kind});
            else setGestureShow(undefined);
          }
          break;

        }
        case 'chat_stream': {
          if (msg.voice_turn && session.snapshot().call) break;
          const first = !streamKey.current;
          const key = streamKey.current ??= 'reply-' + Date.now();
          setMessages((prev) => {
            if (!first) return prev.map(m => m.id === key ? {...m,content:m.content+(msg.content ?? '')} : m);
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
          setAlertId(undefined);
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
          if(data.desktop_first === true && msg.voice_turn){
            const result=directVoice.current?.(msg.content ?? '');
            send({type:'desktop_result',voice_turn:msg.voice_turn,handled:!!result,
              content:result?.message || (result ? 'On it.' : '')});
          }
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
          gesture('puzzled');
          setReading(false);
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
              failed: msg.failed, localMiss:msg.local_miss,
              content: (msg.local_miss?'':'Error: ') + (msg.message ?? 'Unknown error'),
              timestamp: Date.now(),
            },
          ]);
          setStatus('idle');
          break;

        case 'status':
          if (msg.status === 'transcribing') setStatus('working');
          else if (msg.status) setStatus(msg.status as AppStatus);
          break;

        case 'microphones':
          setInputs(msg.inputs ?? []);
          break;
        case 'settings':
        case 'settings_saved': {
          const values = msg.settings as Settings;
          session.micInput = values.mic_input;
          setClock(Date.now());
          setSettings(values);
          setUsage(values.usage);
          setPreview(undefined);
          setModels([]);
          setSelectedCharacter(values.mascot_character);
          setIsSaving(false);
          if (msg.saved || msg.type === 'settings_saved') {
            setMemoryLine(values.local_only ? 'Local Only · chat model off' : 'Settings saved');
            setTestResult({ ok: true, message: 'Settings saved' });
          } else if (values.first_run) {
            firstSetup.current=true;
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
          send({ type: 'get_usage' });
          setTestResult({
            ok: msg.ok as boolean,
            message: (msg.message ?? '') as string,
          });
          break;

        case 'history': {
          selectChat(data.thread);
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
              content: entry.response, source:entry.source,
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
          images.clear(chatId);
          setMood('neutral');
          setEmotion('neutral');
          setMessages([]);
          setHasMoreHistory(false);
          setHistoryOffset(0);
          break;

        case 'agent_state': {
          const agentState = (data.state as string) ?? 'idle';
          setStatus(agentState as AppStatus);
          break;
        }

        case 'companion_line':
          if (!quietRef.current && !document.hidden && msg.content) { setPokeLine(msg.content); showBubble(msg.content); }
          break;
        case 'reminders_list':
          setTimers(((data.reminders as Timer[]) || []).filter(t => t.kind === 'timer'));
          break;
        case 'reminder_cancelled':
          send({type:'organizer'});
          break;
        case 'reminder_set':
          send({type:'organizer'});
          requestNotificationPermission();
          break;

        case 'reminder_fired': {
          send({type:'organizer'});
          setEmotion('surprised');
          const isTimer = msg.reminder?.kind === 'timer';
          if (isTimer) playCue('timer');
          if (isTimer) setTimers(prev => prev.filter(t=>t.id!==msg.reminder?.id));
          const reminderMsg = (msg.reminder as any)?.message ?? 'Reminder';
          setMessages((prev) => [
            ...prev,
            {
              id: Date.now().toString(),
              role: 'system',
              alertId: msg.reminder?.alert_id,
              content: (isTimer ? '\u23F0 ' : '\u23F0 Reminder: ') + reminderMsg,
              timestamp: Date.now(),
            },
          ]);
          showBubble(reminderMsg);
          setAlertId(msg.reminder?.alert_id);
          showNotification(isTimer ? 'Salieri Timer' : 'Salieri Reminder', reminderMsg);
          break;
        }
      }
    });
  }, [onMessage, showBubble, session, send, setDraft, selectChat, gesture, images, chatId]);

  useEffect(() => {
    if (isConnected) {
      setStatus('idle');
      send({ type: 'get_settings' });
      send({ type: 'organizer' });
      send({ type: 'load_history', limit: 50 });

    } else {
      setActions(false);
      endTool('Connection interrupted.');
      readId.current=undefined;
      setClip(null);
      setReading(false);
      setStatus('connecting');
      setIsSaving(false);
      session.reset();
      setMemory({facts:[]});
      setTimers([]);
      streamKey.current = null;
    }
  }, [isConnected, send, session]);

  const cancelClipboard=(reason='Stopped.')=>{
    const request=toolRequest.current;
    if(!request)return;
    send({type:'cancel_clipboard',id:request.id});
    endTool(reason);
  };
  const openClipboard=useCallback(async()=>{
    if(showSettings || isVoiceCall || !isConnected || voiceBusy || clip!==null) return;
    setReadError('');
    setIsExpanded(true);
    dismissBubble();
    let text='';
    try { text=await navigator.clipboard.readText(); } catch { /* Manual paste is available. */ }
    setClip(text);
  },[showSettings,isVoiceCall,isConnected,voiceBusy,clip,dismissBubble]);
  useEffect(()=>{
    const subscription=listen('global-clipboard',()=>{
      if(!document.querySelector('dialog[open]')) void openClipboard();
    });
    return ()=>{void subscription.then(off=>off());};
  },[openClipboard]);
  const [wheelSize,setWheelSize]=useState<number>();
  const scale = wheelSize ?? settings?.mascot_size ?? 184;
  useEffect(()=>{
    if(wheelSize===undefined) return;
    const timer=setTimeout(()=>{
      send({type:'update_settings',settings:{mascot_size:wheelSize}});
    },300);
    return ()=>clearTimeout(timer);
  },[wheelSize,send]);
  useEffect(()=>{
    if(settings?.mascot_size===wheelSize || showSettings || !isConnected) setWheelSize(undefined);
  },[settings?.mascot_size,wheelSize,showSettings,isConnected]);
  const expandedWindow=!!tray || companion.open || mismatch || isExpanded || showSettings || isVoiceCall;
  const hovering = useCompanionWindow(expandedWindow, scale);
  useEffect(()=>{companion.nearby(hovering);},[hovering,companion.nearby]);
  useEffect(()=>{if(expandedWindow)setOrbit(false);},[expandedWindow]);
  const receive=useCallback(()=>{setTray('pocket');companion.observe('drop');},[companion.observe]);
  const pocket=usePocket(tray==='pocket',!expandedWindow && !voiceBusy && !isSpeaking && status==='idle',receive);
  // A real reply, quiet hours or opening the menu takes priority over setup help.
  const idleDesktop=!expandedWindow && !orbit && !pocket.receiving && !silenceEffects &&
    !draft && !rest && !focus && !bubbleVisible && !checks.due && status==='idle';
  useEffect(()=>{
    if(!idleDesktop)setShowHint(false);
    if(expandedWindow || !firstSetup.current)return;
    firstSetup.current=false;
    try{
      const key='salieri.desktopHint.v1';
      if(localStorage.getItem(key))return;
      localStorage.setItem(key,'seen');
    }catch{return;}
    if(idleDesktop && !document.hidden)setShowHint(true);
  },[expandedWindow,idleDesktop]);
  const hintVisible=showHint && idleDesktop;
  const movementAllowed=!tray && !orbit && !pocket.receiving && !silenceEffects && !focus && !rest && settings?.motion!=='still'
    && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canMove=movementAllowed && status==='idle';
  const auto=companion.pet.mode!=='assistant' && !draft && !hintVisible && !bubbleVisible && !companion.reaction;
  const roaming=useRoaming(expandedWindow || !canMove,hovering || !auto,
    companion.home.wander,companion.home.perch,companion.record);
  const collapse=useCallback(()=>{setPetOpen(false);setIsExpanded(false);dismissBubble();},[setPetOpen,dismissBubble]);
  moveRequest.current=trip=>{
    if(!movementAllowed || isVoiceCall || showSettings || companion.open){
      const reason=isVoiceCall ? 'End the call to move on the desktop.' : 'Desktop movement is paused.';
      if(isExpanded)setMemoryLine(reason);
      else showBubble(reason);
      return;
    }
    collapse();
    roaming.travel(trip);
  };
  const petPanel = companion.open && <PetPanel initialPage={initialPage} name={displayName} companion={companion} character={selectedCharacter}
    motionMode={settings?.motion} actions={{working:concentrating,focusBusy:!!focus,canMove,previewRoom,
      still:settings?.motion==='still',quiet:silenceEffects || !!rest || !!desktop.playing,
      start:()=>{if (!focus) {setFocus(beginFocus(25,Date.now()));collapse();}},
      travel:trip=>{if (canMove) {collapse();roaming.travel(trip);}}
    }}/>;

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if(event.isComposing)return;
      if(tray){
        if(event.key==='Escape'){event.preventDefault();setTray(undefined);}
        return;
      }
      if(orbit && event.key==='Escape'){setOrbit(false);return;}
      if(!expandedWindow && event.altKey && event.code==='KeyM' && !event.repeat) {
        event.preventDefault();setOrbit(value=>!value);return;
      }
      if (event.ctrlKey && event.code === 'KeyK' && !event.isComposing && !event.repeat &&
          !showSettings && !isVoiceCall && !inputDisabled && !isSpeaking && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        setIsExpanded(true);
        dismissBubble();
        setActions(true);
        return;
      }
      if (event.key !== 'Escape' || event.isComposing || document.querySelector('dialog[open]')) return;
      if (isVoiceCall) { session.end(); setStatus('idle'); dismissBubble(); return; }
      if (isRecording || voiceBusy || isSpeaking) { session.pause(); setStatus('idle'); return; }
      if (showSettings) setShowSettings(false);
      else if (isExpanded) setIsExpanded(false);
      else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [tray, orbit, expandedWindow, inputDisabled, isExpanded, isVoiceCall, isRecording, voiceBusy, isSpeaking, session, showSettings, dismissBubble]);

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

  const runFocus=useCallback((command:FocusCommand)=>{
    const time=Date.now();
    if(command.kind==='range')return 'Choose a focus time from 1 to 180 minutes.';
    if(!focus){
      if(command.kind!=='start')return 'No session running. Try “focus for 15 minutes”.';
      setFocus(beginFocus(command.minutes,time));
      collapse();
      return;
    }
    const phase=focus.phase==='focus'?'Focus':'Break';
    if(command.kind==='stop'){
      setFocus(null);
      return phase+' stopped.';
    }
    const change=command.kind==='pause' && !focus.paused || command.kind==='resume' && !!focus.paused;
    const next=change ? toggleFocus(focus,time) : focus;
    if(change)setFocus(next);
    const progress=next.plan && next.plan.rounds>1 ? ' · '+next.round+'/'+next.plan.rounds : '';
    const status=next.waiting ? 'Round '+next.round+' is ready. Say “resume focus” to begin.' : phase+progress+(next.paused?' paused':'')+' · '+focusClock(remaining(next,time))+' left.';
    return command.kind==='start' ? status+' Stop it first to start a new session.' : status;
  },[focus,setFocus,collapse]);

  const runPet=useCallback((action:PetCommand)=>{
    if(typeof action!=='string')return petAction(action);
    if(action==='walk'||action==='perch'){
      if(!canMove)return 'Movement is paused. Check focus, quiet hours and reduced motion.';
      collapse();
      roaming.travel(action);
      return;
    }
    openCompanion();
    if(action!=='open')setInitialPage(action);
  },[petAction,canMove,collapse,roaming.travel,openCompanion]);

  const directDesktop=useCallback((text:string):{message?:string;saved?:boolean}|undefined=>{
    if(/^(?:open |show )?(?:my )?(pocket|file pocket|check-?ins)[.!?]*$/i.test(text.trim())){
      setTray(/pocket/i.test(text)?'pocket':'checkins');
      return {};
    }
    const result=checks.schedule(text);
    if(result)return result;
    if(isCheckInRequest(text)){
      return {message:'Check the topic and time. Try “ask me tomorrow at 5 pm about my interview” or “ask me in 10 minutes about practice”.',saved:false};
    }
    const command=focusCommand(text);
    if(command)return {message:runFocus(command)};
    const action=parsePetCommand(text);
    if(action)return {message:runPet(action)};
  },[checks.schedule,runFocus,runPet]);
  directVoice.current=directDesktop;

  const handleSendMessage = useCallback((text: string, image?: string, choice?: string) => {
    setGestureShow(undefined);
    if(session.snapshot().performance)session.pause('');
    const reply=(content:string)=>{
      if (isExpanded) {
        setMessages(prev=>[...prev,{id:'pet-'+Date.now()+'-'+prev.length,role:'system',content,timestamp:Date.now()}]);
      } else showBubble(content);
    };
    const result=!image && !choice && directDesktop(text);
    if(result){
      if(result.message)reply(result.message);
      return result.saved;
    }
    suspendVoice();
    if (!send({ type: 'chat', content: text, image, choice })) {
      setMemoryLine('Disconnected. Try again when connected.');
      return false;
    }
    prepareAudio();
    setMessages((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        role: 'user',
        image,
        content: image ? '▧ Image shared\n' + text : text,
        timestamp: Date.now(),
      },
    ]);
    setStatus('thinking');
    setBubbleMessage(null);
    dismissBubble();
    setPokeLine('');
    return true;
  }, [directDesktop, send, dismissBubble, suspendVoice, isExpanded, showBubble, session]);

  const stopReply = () => {
    setGestureShow(undefined);
    if(readId.current) return suspendVoice();
    setReading(false);
    session.pause();
    send({type:'stop_generation'});
  };
  const chatSend = (packet:Record<string,unknown>)=>{
    if(packet.type==='read_aloud'){
      prepareAudio();
      setReadError('');
      readId.current=crypto.randomUUID();
      if(send({...packet,read_id:readId.current})) setReading(true);
      else {
        readId.current=undefined;
        setReadError('Reconnect to read this text.');
      }
      return;
    }
    send(packet);
  };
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
    setJumpStudio(false);
    suspendVoice();
    setPreview(undefined);
    setShowSettings(true);
    setTestResult(null);
    setModels([]);
  };

  // The socket listener is stable. Resolve against current focus and pet state
  // when a final response arrives, outside of React state updater callbacks.
  runDesktop.current=packet=>{
    const cmd=decodeDesktop(packet);
    if(!cmd)return 'That control is unavailable.';
    if('pet' in cmd)return runPet(cmd.pet) ?? 'On it.';
    if('focus' in cmd)return runFocus(cmd.focus) ?? 'Focus started.';
    if('checkin' in cmd)return checks.saveCheckIn(cmd.checkin).message;
    if(isVoiceCall || document.querySelector('dialog[open]'))return 'Finish your call or close the current panel first.';
    setIsExpanded(true);
    switch(cmd.panel){
      case 'planner': requestAnimationFrame(()=>plannerOpen.current?.());break;
      case 'studio': case 'settings': handleOpenSettings();setJumpStudio(cmd.panel==='studio');break;
      case 'actions': setActions(true);break;
      case 'pocket': case 'checkins': setTray(cmd.panel);break;
      case 'clipboard': setClip('');break; // Only direct user gestures may read the clipboard.
    }
    return 'Opening '+cmd.panel+'.';
  };

  const loadMoreHistory = useCallback(() => {
    if (loadingHistory || !hasMoreHistory) return;
    setLoadingHistory(true);
    send({ type: 'load_history', limit: 50, offset: historyOffset });
  }, [loadingHistory, hasMoreHistory, historyOffset, send]);

  const handleClearHistory = useCallback(() => {
    send({ type: 'clear_history' });
  }, [send]);

  if (mismatch) return <div className="app-container app-container--expanded error-boundary" data-tauri-drag-region>
    <h2>Another Salieri is running</h2>
    <p>Quit the previous version from the Windows tray. This window will reconnect to the {series} backend.</p>
    <button className="settings-btn" style={{flex:'none'}} onClick={()=>window.location.reload()}>Reconnect</button>
  </div>;

  function selectOrbit(id:OrbitAction){
    setOrbit(false);
    if(id==='pocket'||id==='checkins'){setTray(id);return;}
    if(id==='chat'){toggleExpand();return;}
    if(id==='settings'){handleOpenSettings();return;}
    if(id==='focus'){
      if(focus)showBubble('Use the timer below to pause or end your session.');
      else {dismissBubble();setFocus(beginFocus(25,Date.now()));}
      return;
    }
    openCompanion();
    setInitialPage(id==='garden'?'Garden':id==='room'?'Room':'Care');
  }
  const alert=alertId && bubbleVisible && !orbit && !pocket.receiving &&
    board?.alerts.find(item=>item.id===alertId && item.message===bubbleMessage);
  const due=!expandedWindow && !orbit && !silenceEffects && !rest && !draft && !focus &&
    !pocket.receiving && !bubbleVisible && status==='idle' && !companion.reaction && checks.due;
  const withPack=(view:React.ReactNode)=><PackContext.Provider value={pack}>{view}</PackContext.Provider>;
  if(tray==='pocket')return withPack(<Pocket character={selectedCharacter} motion={settings?.motion} night={hour<6 || hour>=18}
    outfit={companion.pet.outfit} {...pocket} close={()=>setTray(undefined)}/>);
  if(tray==='checkins')return withPack(<CheckIns checks={checks} close={()=>setTray(undefined)}/>);
  if (showSettings) {
    return withPack(
      <div className="app-container app-container--expanded">
        <TitleBar onSuspend={suspendVoice} onBack={() => setShowSettings(false)} />
        <SettingsPanel jumpStudio={jumpStudio} packError={loaded?.error}
          settings={settings} memory={memory} sendMemory={sendMemory} usage={usage} onTheme={setPreview}
          inputs={inputs} send={send} connection={isConnected ? 'Local backend connected · '+serverVersion+
            (lastPong ? ' · Last heartbeat '+new Date(lastPong).toLocaleTimeString() : '') : 'Reconnecting to local backend'}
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
    return withPack(
      <div className="app-container app-container--expanded">
        <VoiceCall name={displayName} outfit={companion.pet.outfit}
          show={show}
          reaction={companion.reaction?.special==='attend'||companion.reaction?.special==='puzzled' ? companion.reaction : undefined}
          character={selectedCharacter}
          emotion={faceEmotion}
          voice={voice} motionMode={settings?.motion}
          session={session}
          onPause={cancelVoice}
          ttsEnabled={!!settings?.tts_enabled}
          onEnd={() => { session.end(); streamKey.current = null; setStatus('idle'); dismissBubble(); }}
        />
      </div>
    );
  }

  if (isExpanded) {
    return withPack(
      <div className="app-container app-container--expanded">
        {petPanel}
        <TitleBar
          scene={companion.home.scene}
          still={settings?.motion==='still' || (silenceEffects && !performing)}
          night={hour<6 || hour>=18}
          folded={readingHistory || !!focus || timers.length>0 || clip!==null}
          portrait={
        <Mascot
          show={show}
          character={selectedCharacter}
          emotion={faceEmotion}
          isSpeaking={isSpeaking}
          speechLevel={speechLevel} speechShape={voice.speechShape} motionMode={settings?.motion} onPoke={reactToPoke} status={avatarStatus}
          outfit={companion.pet.outfit} reaction={companion.reaction} onPetMenu={openCompanion} onPat={pat} onWave={wave} rare={companion.rare}
          onClick={toggleExpand}
          size="small"
        />
        } onCompanion={openCompanion} status={companionLabel} characterName={displayName} onSuspend={suspendVoice} localOnly={settings?.local_only} onBack={toggleExpand}
          onOpenSettings={handleOpenSettings}
          profiles={settings?.local_only ? undefined : settings?.profiles} onSwitch={name=>handleSaveSettings({switch_profile:name})}
          disabled={inputDisabled || isSaving} />
        {focus && <FocusControl value={focus} change={setFocus} task={linkedTask?.title}/>}
        <Timers items={timers} cancel={cancelTimer} send={send} />
        {focus?.phase==='break' && linkedTask && !linkedTask.done &&
          <div className="finish-task"><span>Finished {linkedTask.title}?</span>
            <button onClick={()=>send({type:'organizer',action:'finish_task',item_id:linkedTask.id})}>Mark done</button>
          </div>}
        {clip!==null && <ClipboardTools initial={clip} localOnly={!!settings?.local_only}
          model={settings?.utility_model || settings?.model || ''}
          cancel={cancelClipboard} close={()=>{cancelClipboard();setClip(null);}}
          reading={reading||isSpeaking} stopReading={stopReply} readError={readError}
          read={text=>{if(inputDisabled) throw new Error('Finish playback first.');chatSend({type:'read_aloud',content:text});}}
          ask={(action,content,language)=>new Promise<string>((resolve,reject)=>{
            if(inputDisabled || toolRequest.current || settings?.local_only) return reject(new Error('Model requests are unavailable right now.'));
            const id=crypto.randomUUID();
            toolRequest.current={id,resolve,reject,timer:window.setTimeout(()=>cancelClipboard('Request timed out.'),50000)};
            if(!send({type:'clipboard_tool',id,action,content,language})) endTool('Reconnect to the local service.');
          })}/>}
        <ChatArea readingHistory={readingHistory} onReading={setReadingHistory} onPlan={(kind,title)=>planMessage.current?.(kind,title)} onClearHistory={handleClearHistory} drafts={drafts} recovery={recovery} card={card} board={board} onChoice={(text,token)=>handleSendMessage(text,undefined,token)}
          performing={!!performing}
          localOnly={!!settings?.local_only} onActions={()=>setActions(true)} send={chatSend} onSend={handleSendMessage} onStop={stopReply} disabled={inputDisabled} speaking={isSpeaking}
          character={selectedCharacter} onStart={text=>setDraft(prev=>prev ? prev+'\n'+text : text)}
          onKeep={text=>{pendingNote.current=true;sendMemory('save_memory',undefined,text);}}
          connected={isConnected}
          messages={messages}
          messagesEndRef={messagesEndRef} scrollHeight={scrollHeight} chatId={chatId}
          isThinking={status === 'thinking' || reading || (status === 'working' && !voiceBusy)}
          hasMore={hasMoreHistory}
          loadingMore={loadingHistory}
          onLoadMore={loadMoreHistory}
        />
        <InputArea name={displayName} key={chatId} tools={<>
        {sleep && <button className="settings-link" onClick={()=>handleSendMessage('wake up')}>Wake</button>}
        <Organizer command={handleSendMessage} captureRef={planMessage} openRef={plannerOpen} openPanel={page=>{openCompanion();setInitialPage(page);}}
          studio={()=>{handleOpenSettings();setJumpStudio(true);}} blocks={log.blocks} board={board} send={send} stats={stats} focus={focus}
          actions={actions} clipboard={()=>void openClipboard()} closeActions={()=>setActions(false)}
          localOnly={!!settings?.local_only} toggleLocal={()=>handleSaveSettings({local_only:!settings?.local_only})}
          onFocus={(taskId,minutes=25,plan)=>setFocus(plan?startPlan(plan,Date.now(),taskId):{...beginFocus(minutes,Date.now()),taskId})}/>
        {!focus && <FocusControl value={focus} change={setFocus} />}
        </>}
          imageTarget={settings && imageScope && chatId ? settings.profile_name + ' · ' + settings.model : undefined}
          attachment={{image:imageDraft,clear:()=>images.clear(chatId),choose:async file=>{
            const accepted=await images.choose(chatId,()=>prepareImage(file));
            if(!accepted)setMemoryLine('Four chats have attachments. Send or remove an image first.');
          }}}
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

  return withPack(
    <div className="app-container app-container--compact" style={{'--mascot-size':scale+'px'} as React.CSSProperties}>
      {petPanel}
      {!focus && timers.length > 0 && <div className="floating-timer"><Timers items={timers} cancel={cancelTimer} compact expand={toggleExpand}/></div>}
      {focus && <div className="floating-timer">
        <FocusControl compact value={focus} change={setFocus}/>
        {timers.length>0 && <button className="timer-count" onClick={toggleExpand} aria-label={'Show all timers · '+timers.length}>
          <Icon name="timer" size={14}/>{timers.length}
        </button>}
      </div>}
      {desktop.playing && !concentrating && !rest && !desktop.quiet && !isSpeaking && !isRecording && <span className="music-note" aria-hidden="true">♫</span>}
      {(status==='thinking'||isSpeaking||reading) && <button className="compact-stop" onClick={stopReply}>Stop</button>}
      {orbit && <OrbitMenu choose={selectOrbit} working={false} dismiss={()=>setOrbit(false)}/>}
      {due && <CheckBubble entry={due} checks={checks} answer={positive=>{
        petAction({type:'play',activity:positive?'wave':'pat'});
        showBubble(positive?(selectedCharacter==='male'?'Knew you’d pull it off.':'I knew you would. Still proud, though.'):'Come sit with me for a bit. We can take it slowly.');
      }}/>}
      {alert ? <div className="check-bubble" aria-label="Desktop reminder">
        <p>{alert.message}</p>
        <AlertActions key={alert.id} alert={alert} disabled={!isConnected} send={packet=>{
          if(send(packet)){dismissBubble();setAlertId(undefined);}
        }}/>
      </div> : <SpeechBubble
        message={pocket.receiving?'Drop into Pocket':hintVisible?'Right-click me for shortcuts!':bubbleMessage}
        isThinking={status === 'thinking' && !bubbleMessage}
        isVisible={!orbit && (pocket.receiving || bubbleVisible || hintVisible || status === 'thinking')}
        pending={status === 'thinking' || isSpeaking}
        onDismiss={dismissBubble}
        onRead={toggleExpand}
      />}
      <Mascot
        show={show}
        gait={roaming.gait} step={roaming.step} shelf={roaming.shelf} work={concentrating && companion.home.work}
        onResize={step=>{if(!expandedWindow && isConnected && !inputDisabled && !isSpeaking) setWheelSize(v=>Math.min(300,Math.max(120,(v??scale)+step)));}}
        onOrbit={()=>setOrbit(value=>!value)}
        job={pocket.receiving?'parcel':(alert || timers.length) && !companion.reaction && !concentrating && !roaming.gait && status==='idle' && !isSpeaking && !rest?'clock':undefined}
        onCarry={()=>{companion.record('carry');companion.observe('land');}}
        character={selectedCharacter}
        emotion={faceEmotion}
        isSpeaking={isSpeaking}
        speechLevel={speechLevel} speechShape={voice.speechShape} motionMode={settings?.motion} onPoke={reactToPoke} status={avatarStatus}
        outfit={companion.pet.outfit} reaction={companion.reaction} onPetMenu={openCompanion} onPat={pat} onWave={wave} rare={companion.rare}
        onClick={toggleExpand}
      />
      <InputArea name={displayName}
        draft={draft} onDraft={setDraft} visible={hovering && !orbit && !pocket.receiving}
        onSend={imageDraft ? ()=>{setIsExpanded(true);return false;} : handleSendMessage}
        onVoiceRecord={handleVoiceRecord}
        onOpenSettings={handleOpenSettings}
        onToggleChat={toggleExpand}
        disabled={inputDisabled} voice={voice} onCancel={cancelVoice}
        isRecording={isRecording}
      />
    </div>
  );
};
