import {useEffect,useState} from 'react';
import {validatePocket} from '../utils/pocketFiles';

// WebView2 HTML drag/drop is enabled in tauri.conf.json. Only user-provided
// File objects enter the session, never arbitrary paths from a chat request.
export function usePocket(open:boolean,available:boolean,onDrop:()=>void){
  const [files,setFiles]=useState<File[]>([]);
  const [error,setError]=useState('');
  const [receiving,setReceiving]=useState(false);
  useEffect(()=>{
    if(open)return;
    let idle=0;
    const drag=(e:DragEvent)=>{
      if(!e.dataTransfer?.types.includes('Files'))return;
      e.preventDefault();
      e.dataTransfer.dropEffect=available?'copy':'none';
      if(!available)return;
      setReceiving(true);
      window.clearTimeout(idle);
      idle=window.setTimeout(()=>setReceiving(false),400);
    };
    const drop=(e:DragEvent)=>{
      if(!e.dataTransfer?.types.includes('Files'))return;
      e.preventDefault();
      setReceiving(false);
      if(!available)return;
      const incoming=Array.from(e.dataTransfer.files);
      const next=[...files,...incoming];
      const issue=incoming.length?validatePocket(next):'Choose individual files.';
      if(!issue)setFiles(next);
      setError(issue);
      onDrop();
    };
    window.addEventListener('dragover',drag);window.addEventListener('drop',drop);
    return ()=>{
      window.removeEventListener('dragover',drag);window.removeEventListener('drop',drop);
      window.clearTimeout(idle);setReceiving(false);
    };
  },[open,available,files,onDrop]);
  return {files,change:setFiles,error,setError,receiving};
}
