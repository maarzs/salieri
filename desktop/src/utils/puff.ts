import { packWave, rate, render } from '../../voice-lab/sound.js';
import salieri from '../../voice-lab/salieri.json';
import maestro from '../../voice-lab/maestro.json';
import type { WSMessage } from '../types';

// Use the same normalization, renderer and PCM encoding as Voice Studio.
export function puffAudio(text:string, male:boolean) {
  const voice = (male ? maestro : salieri).voice;
  const {pcm,events} = render(text.slice(0,240), {...voice,variation:voice.variation/100}, male);
  const bytes = packWave(pcm,rate);
  let raw = '';
  for(let i=0;i<bytes.length;i+=8192) raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  const shapes = ['round','wide','open'] as const;
  const timings:WSMessage['timings'] = events.map(({at,length,unit})=>[
    Math.round((at+.025)*1000), Math.round((at+.025+length)*1000), shapes[unit%3],
  ]);
  return {audio:btoa(raw), timings};
}

// Synchronous by design. A tts_done frame must never overtake its audio in a call.
export function resolveChatter(message:WSMessage) {
  const {puff} = message;
  if (!message.audio && typeof puff?.text==='string' && typeof puff.male==='boolean' &&
      (message.type==='tts_audio' || message.type==='voice_tools')) {
    Object.assign(message,puffAudio(puff.text,puff.male));
  }
}
