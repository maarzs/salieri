import {foods,wearables} from './pet';
import type {FocusCommand} from './focusCommand';
import type {PetCommand} from './petCommands';
import type {CheckIn} from './checkIns';

const panels=['planner','settings','studio','actions','clipboard','pocket','checkins'] as const;
type Desktop = {pet:PetCommand} | {focus:FocusCommand} | {panel:typeof panels[number]} | {checkin:CheckIn};

// A model can request a known app control. No string from a tool call goes
// through the chat sender, clipboard reader, file system or native shell.
export function decodeDesktop(packet:unknown, now=Date.now()):Desktop|null {
  if(!packet || typeof packet!=='object')return null;
  const {type,action,minutes,due,topic}=packet as Record<string,unknown>;
  if(type!=='desktop_action' || typeof action!=='string')return null;
  const panel=panels.find(p=>'open_'+p===action);
  if(panel)return {panel};
  if(action==='add_checkin'){
    if(typeof topic!=='string'||!topic.trim()||topic.length>140||typeof due!=='number'||
       !Number.isSafeInteger(due)||due<=now||due>now+7*86400000)return null;
    return {checkin:{topic,due,id:due+'-'+topic.toLowerCase()}};
  }
  if(action==='start_focus'){
    if(typeof minutes!=='number'||!Number.isInteger(minutes)||minutes<1||minutes>180)return null;
    return {focus:{kind:'start',minutes}};
  }
  if(action==='focus_status')return {focus:{kind:'status'}};
  for(const kind of ['pause','resume','stop'] as const){
    if(action===kind+'_focus')return {focus:{kind}};
  }
  if(action==='open_care')return {pet:'open'};
  for(const page of ['Garden','Room','Postcard','Stickers','Diary','Life'] as const){
    if(action==='open_'+page.toLowerCase())return {pet:page};
  }
  if(action==='walk'||action==='perch')return {pet:action};
  if(action==='clear_accessories')return {pet:{type:'clear'}};
  for(const activity of ['pat','poke','wave','read','nap','ball'] as const){
    if(action===(activity==='read'?'read_book':activity))return {pet:{type:'play',activity}};
  }
  const food=foods.find(key=>action==='feed_'+key);
  if(food)return {pet:{type:'feed',item:food}};
  const wear=wearables.find(key=>action==='wear_'+key);
  return wear ? {pet:{type:'wear',item:wear}} : null;
}
