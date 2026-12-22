import careUrl from '../assets/illustrations/care.webp';

// Shared between the menu, the drag preview and the articulated canvas.
export const cells = {
  tea:0,coffee:1,cake:2,berry:3,ears:4,crown:5,glasses:6,flower:7,
  bow:8,pat:9,poke:10,ball:11,read:12,nap:13,music:14,wave:15,
}

export const careImage = new Image();
careImage.src = careUrl;

export function paintItem(ctx:CanvasRenderingContext2D, item:keyof typeof cells, cx:number, cy:number, size:number) {
  if (!careImage.complete || !careImage.naturalWidth) return;
  const idx=cells[item];
  const cell=careImage.naturalWidth/4;
  ctx.drawImage(careImage,idx%4*cell,Math.floor(idx/4)*cell,cell,cell,cx-size/2,cy-size/2,size,size);
}
