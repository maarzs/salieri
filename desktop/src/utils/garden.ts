export const flowers=['sunflower','tulip','daisy'] as const;
export type Flower=typeof flowers[number];
export type Garden={
  seed:Flower; growth:number; watered:string;
  blooms:Record<Flower,number>; lastFocus:number;
};
export type Gardening=
  | {type:'water';day:string}
  | {type:'focus';end:number}
  | {type:'plant';seed:Flower}
  | {type:'pick'};

export function gardenDay(now:number){
  const d=new Date(now);
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
function validDay(day:string){
  return typeof day==='string' && /^\d{4}-\d\d-\d\d$/.test(day) && gardenDay(Date.parse(day+'T12:00:00'))===day;
}

const count=(n:unknown)=>typeof n==='number' && Number.isSafeInteger(n) && n>0?n:0;
export function restoreGarden(raw:string|null,baseline=0):Garden{
  const g:Garden={seed:'sunflower',growth:0,watered:'',blooms:{sunflower:0,tulip:0,daisy:0},lastFocus:count(baseline)};
  if(!raw)return g;
  try{
    const data=JSON.parse(raw);
    if(!data||!flowers.includes(data.seed))return g;
    g.seed=data.seed;
    g.growth=Math.min(3,count(data.growth));
    if(validDay(data.watered))g.watered=data.watered;
    for(const f of flowers)g.blooms[f]=count(data.blooms?.[f]);
    g.lastFocus=count(data.lastFocus);
  }catch{/* Leave corrupted storage out of the room. */}
  return g;
}

export function tendGarden(g:Garden,action:Gardening):Garden{
  switch(action.type){
    case 'plant':
      return g.growth===0 && flowers.includes(action.seed)?{...g,seed:action.seed}:g;
    case 'water':
      if(!validDay(action.day)||action.day===g.watered||g.growth===3)return g;
      return {...g,watered:action.day,growth:g.growth+1};
    case 'focus':
      // Remember a completed session even if the flower was already open.
      if(count(action.end)<=g.lastFocus)return g;
      return {...g,growth:Math.min(3,g.growth+1),lastFocus:action.end};
    case 'pick':
      if(g.growth!==3)return g;
      return {...g,growth:0,blooms:{...g.blooms,[g.seed]:g.blooms[g.seed]+1}};
  }
}
