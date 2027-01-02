export const rate: number;
export function packWave(samples: Float32Array, sampleRate: number): Uint8Array;
export function render(text:string, preset:{
  source:string; mood:string; pitch:number; speed:number; tone:number; soft:number;
  variation:number; swing:number; seed:number;
}, male:boolean, bank?:Float32Array[]): {
  pcm:Float32Array;
  events:{at:number; length:number; unit:number}[];
};
