import type { Moment } from '../utils/moments';
import './illustration.css';

// A fixed grid keeps a whole set in one decoded image. Percentages position
// the unused space, so the last column and row both land at 100%.
export function Illustration({sheet,index,size}:{sheet:'room'|'care'|'sticker';index:number;size?:number}) {
  const columns=sheet==='room'?3:4;
  const rows=sheet==='room'?2:4;
  const x=(index%columns)*100/(columns-1);
  const y=Math.floor(index/columns)*100/(rows-1);
  return <span aria-hidden="true" className={'illustration '+sheet+'-piece'}
    style={{width:size,height:size,backgroundSize:columns*100+'% '+rows*100+'%',backgroundPosition:x+'% '+y+'%'}}/>;
}

const stickerCells:Record<Moment|'journal',number>={
  pat:0,poke:1,feed:2,play:3,dress:4,focus:5,task:6,routine:7,
  room:8,walk:9,perch:10,carry:11,butterfly:12,comet:13,sneeze:14,journal:15,
};
export function Sticker({kind,size}:{kind:Moment|'journal';size:number}) {
  return <Illustration sheet="sticker" index={stickerCells[kind]} size={size}/>;
}
