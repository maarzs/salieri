import {build} from 'vite';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const out=await build({configFile:false,logLevel:'error',build:{
  target:'es2022',write:false,rollupOptions:{input:'stage.mjs',output:{format:'iife',inlineDynamicImports:true}}
}});
const js=out.output[0].code.replaceAll(/<\/script/gi,'<\\/script');
const license=readFileSync('node_modules/three/LICENSE','utf8');
mkdirSync('../../visual-results',{recursive:true});
writeFileSync('../../visual-results/tiny-stage.html',readFileSync('index.html','utf8').replace('/*JS*/',()=>'/*'+license+'*/\n'+js));