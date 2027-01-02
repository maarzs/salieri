// Build in isolation. No Salieri app entry points or package scripts are changed.
import {build} from 'esbuild';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const text=path=>readFileSync(path,'utf8');
const pack=(key,from,to,ratio)=>{
  // Only short original vowel and syllable cuts from the existing reactions.
  const file='../src/assets/reactions/'+key+'.ogg';
  const samples=execFileSync('ffmpeg',['-v','error','-i',file,'-af',
    'atrim=start='+from/1000+':end='+to/1000+',asetrate='+Math.round(48000*ratio)+',aresample=24000',
    '-f','s16le','-ac','1','pipe:1']);
  if(samples.length<2100) throw Error('Missing segment '+file);
  return samples.toString('base64');
};
const banks=[
  [['f-en-wave-2',280,555,.93],['f-id-wave-0',288,476,.93],['f-id-pat-3',20,151,1.12],
   ['f-en-berry-4',225,431,1.16],['f-id-poke-0',186,302,.83],['f-id-cake-0',13,136,.78],
   ['f-id-berry-0',8,134,1.03],['f-en-poke-2',8,154,.89],['f-id-poke-1',158,274,.82],['f-id-wave-3',351,468,.77]],
  [['m-id-wave-3',163,290,1.12],['m-id-coffee-3',170,300,1.41],['m-id-berry-0',8,160,1.36],
   ['m-id-cake-2',15,148,1.29],['m-id-poke-0',103,213,1.07],['m-id-poke-2',169,298,.94],
   ['m-id-coffee-5',115,296,1.09],['m-en-coffee-4',408,594,1.49],['m-id-ball-1',265,391,1.38],['m-en-wave-4',491,697,1.38]]
].map(bank=>bank.map(args=>pack(...args)));
const {outputFiles}=await build({entryPoints:['studio.js'],bundle:true,write:false,format:'iife',minify:true,
  define:{STUDIO_SAMPLES:JSON.stringify(banks)},target:'es2021',legalComments:'inline'});
const room=readFileSync('../src/assets/illustrations/lamplight.webp').toString('base64');
const license=text('../scripts/chibi/node_modules/three/LICENSE');
const page=text('studio.html').replace('/*STYLE*/',()=>text('studio.css').replace('ROOM_IMAGE',room))
.replace('/*CODE*/',()=>outputFiles[0].text.replace(/<\/script/gi,'<\\/script'))
.replace('THREE_LICENSE',()=>license);
mkdirSync('../../release',{recursive:true});
writeFileSync('../../release/Salieri Voice Studio.html',page);
console.log('Voice Studio ready', Math.round(page.length/1024),'KiB');