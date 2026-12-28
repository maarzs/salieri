import {useCallback, useEffect, useState, type SetStateAction} from 'react';
import {restoreDrafts, serializeDrafts} from '../utils/draftStore';

// An absent key means storage is off. The empty JSON array keeps opt-in
// and content together, including when the last draft has been sent.
const key='salieri.drafts.v1';

function read(){
  let raw=null;
  try{raw=localStorage.getItem(key);}catch{/* Session drafts still work. */}
  const drafts=restoreDrafts(raw);
  return {chatId:0,drafts,remember:raw!==null && (raw==='[]'||drafts.size>0)};
}

export function useChatDrafts(){
  const [{chatId,drafts,remember},setComposer]=useState(read);
  const [error,setError]=useState('');
  const save=(on:boolean)=>{
    try{
      if(on) localStorage.setItem(key,serializeDrafts(drafts));
      else localStorage.removeItem(key);
      setError('');
      return true;
    }catch{
      setError(on?'Could not save unsent text on this device.':'Could not remove stored drafts. Try again.');
      return false;
    }
  };
  useEffect(()=>{
    if(remember)save(true);
  },[remember,drafts]);

  const setDraft=useCallback((next:SetStateAction<string>)=>{
    setComposer(state=>{
      const {chatId,drafts}=state;
      const text=typeof next==='function'?next(drafts.get(chatId)??''):next;
      if((drafts.get(chatId)??'')===text)return state;
      const saved=new Map(drafts);
      saved.delete(chatId);
      if(text)saved.set(chatId,text);
      return {...state,drafts:saved};
    });
  },[]);
  const selectChat=useCallback((id:unknown)=>{
    if(typeof id!=='number'||!Number.isSafeInteger(id)||id<=0)return;
    setComposer(state=>{
      if(state.chatId===id)return state;
      const saved=new Map(state.drafts);
      if(!state.chatId && saved.has(0)){
        const typed=saved.get(0)!;
        saved.delete(0);
        const prior=saved.get(id);
        saved.set(id,prior?prior+'\n'+typed:typed);
      }
      return {...state,chatId:id,drafts:saved};
    });
  },[]);
  const toggle=(on:boolean)=>{
    if(save(on))setComposer(state=>({...state,remember:on}));
  };
  return {chatId,drafts,draft:drafts.get(chatId)??'',setDraft,selectChat,
    recovery:{remember,toggle,error}};
}
