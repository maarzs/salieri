import { validatePlan,type FocusPlan } from './focusPlan';

/** Absolute deadlines survive a suspended or throttled WebView. */
export type Focus = { plan?:FocusPlan; round?:number; waiting?:boolean; taskId?:number; phase: 'focus' | 'break'; duration: number; end: number; paused: number };
export function beginFocus(minutes: number, now: number, phase: Focus['phase'] = 'focus'): Focus {
  const duration = minutes * 60000;
  return { phase, duration, end: now + duration, paused: 0 };
}
export function startPlan(plan: FocusPlan, now:number, taskId?:number):Focus {
  return {...beginFocus(plan.work,now), plan, round:1, taskId};
}
export function remaining(state: Focus, now: number) {
  return state.paused || Math.max(0, state.end - now);
}
export function toggleFocus(state: Focus, now: number): Focus {
  if (state.paused) return { ...state, end: now + state.paused, paused: 0, waiting:false };
  return { ...state, paused: remaining(state, now) };
}
export function clock(ms: number) {
  const seconds = Math.ceil(ms / 1000);
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}

// One snapshot keeps the completed block and next phase in sync on restart.
export type SessionLog = { active: Focus|null; blocks: {end:number; minutes:number}[] };
export const storageKey = 'salieri.focus.v1';

export function advance(log:SessionLog, now:number):SessionLog {
  const f = log.active;
  if (!f || f.paused || f.end > now) return log;
  // Wait for a deliberate restart at every round boundary, even after sleep.
  const {plan,round,taskId}=f;
  const next=()=>{
    if (!plan || !round || round>=plan.rounds) return null;
    const block=beginFocus(plan.work,now);
    return {...block, paused:block.duration, waiting:true, plan, round:round+1, taskId};
  };
  if (f.phase === 'break') return {...log,active:next()};
  const rest = {...beginFocus(plan?.rest??5,f.end,'break'),taskId,plan,round};
  const blocks = [...log.blocks, {end:f.end,minutes:f.duration/60000}].slice(-500);
  return {active:rest.end > now ? rest : next(),blocks};
}

export function restore(raw:string|null,now:number):SessionLog {
  const empty = {active:null,blocks:[]};
  if (!raw) return empty;
  try {
    const {active:f,blocks} = JSON.parse(raw);
    if (!Array.isArray(blocks) || !blocks.every(b=>Number.isFinite(b.end) && b.minutes>0 && b.minutes<=180)) return empty;
    const valid = f && ['focus','break'].includes(f.phase) && Number.isFinite(f.end) &&
      Number.isFinite(f.duration) && f.duration>0 && f.duration<=10800000 && f.end<=now+10800000 &&
      Number.isFinite(f.paused) && f.paused>=0 && f.paused<=f.duration;
    if(!valid) return {active:null,blocks};
    const plan=validatePlan(f.plan);
    const planned=plan && Number.isInteger(f.round) && f.round>=1 && f.round<=plan.rounds &&
      f.duration===(f.phase==='break'?plan.rest:plan.work)*60000;
    const active:Focus={phase:f.phase,duration:f.duration,end:f.end,paused:f.paused};
    if(Number.isSafeInteger(f.taskId)) active.taskId=f.taskId;
    if(planned && plan){
      active.plan=plan;
      active.round=f.round;
      if(f.waiting===true && f.paused===f.duration && f.phase==='focus') active.waiting=true;
    }
    return advance({active,blocks},now);
  } catch {return empty;}
}

export function todayStats(log:SessionLog,now:number) {
  const day = new Date(now).toDateString();
  const blocks = log.blocks.filter(b=>new Date(b.end).toDateString()===day);
  return {count:blocks.length, minutes:blocks.reduce((sum,b)=>sum+b.minutes,0)};
}
