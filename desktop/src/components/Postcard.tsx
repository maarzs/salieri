import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Mascot} from './Mascot';
import {GardenFlower} from './GardenFlower';
import type {Outfit} from '../utils/pet';
import {flowers,type Flower,type Garden} from '../utils/garden';
import {wrapCaption,postcardName} from '../utils/postcard';
import morning from '../assets/illustrations/morning.webp';
import lake from '../assets/illustrations/lake.webp';
import study from '../assets/illustrations/study.webp';
import './postcard.css';

const scenes={Dawn:morning,Lake:lake,Study:study};
const poses=['wave','read','pat','idle'] as const;
type Pose=typeof poses[number];
type Props={
  character:'male'|'female'; name:string; outfit:Outfit; garden:Garden;
  back:()=>void;
};
async function image(src:string){
  const img=new Image();
  img.src=src;
  await img.decode();
  return img;
}

function paint(canvas:HTMLCanvasElement,scene:HTMLImageElement,portrait:HTMLCanvasElement,stamp:HTMLImageElement|undefined,caption:string,day:string){
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle='#fff7e7';
  ctx.fillRect(0,0,1000,800);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(28,28,944,594,8);
  ctx.clip();
  const scale=Math.max(944/scene.width,594/scene.height);
  ctx.drawImage(scene,500-scene.width*scale/2,325-scene.height*scale/2,scene.width*scale,scene.height*scale);
  const light=ctx.createLinearGradient(0,390,0,622);
  light.addColorStop(0,'transparent');
  light.addColorStop(1,'#2e123a45');
  ctx.fillStyle=light;
  ctx.fillRect(0,390,1000,232);
  ctx.fillStyle='#24132166';
  ctx.beginPath();ctx.ellipse(500,567,115,16,0,0,Math.PI*2);ctx.fill();
  ctx.shadowColor='#1d0d2988';ctx.shadowOffsetY=10;ctx.shadowBlur=12;
  ctx.drawImage(portrait,218,44,564,564);
  ctx.restore();

  // A perforated stamp uses only a locally picked flower or the default motif.
  ctx.save();
  ctx.translate(856,142);ctx.rotate(.105);
  ctx.fillStyle='#fffbea';
  ctx.fillRect(-68,-78,136,156);
  for(const side of [-1,1]){
    for(let y=-70;y<=70;y+=14){
      ctx.beginPath();ctx.arc(68*side,y,5,0,Math.PI*2);ctx.fill();
    }
    for(let x=-60;x<=60;x+=15){
      ctx.beginPath();ctx.arc(x,78*side,5,0,Math.PI*2);ctx.fill();
    }
  }
  ctx.fillStyle='#e1ead8';ctx.fillRect(-59,-69,118,138);
  ctx.strokeStyle='#4e7368';ctx.lineWidth=2;ctx.strokeRect(-55,-65,110,130);
  if(stamp)ctx.drawImage(stamp,-56,-65,112,112);
  else{
    ctx.fillStyle='#386855';
    ctx.font='74px Georgia, serif';ctx.textAlign='center';
    ctx.fillText('✦',0,14);
  }
  ctx.textAlign='center';ctx.fillStyle='#31534b';ctx.font='bold 15px Georgia, serif';
  ctx.fillText('S A L I E R I',0,56);
  ctx.restore();

  ctx.fillStyle='#363a37';
  ctx.font='italic 42px Georgia, serif';
  const width=day?658:896;
  const lines=wrapCaption(caption,width,line=>ctx.measureText(line).width);
  lines.forEach((line,i)=>ctx.fillText(line,52,lines.length>1?693+i*52:719,width));
  if(day){
    ctx.strokeStyle='#b7ac92';ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(742,657);ctx.lineTo(742,759);ctx.stroke();
    ctx.fillStyle='#526558';ctx.font='bold 26px Georgia, serif';ctx.textAlign='center';
    ctx.fillText(day,851,714,186);
    ctx.textAlign='start';
  }
}

export function Postcard({character,name,outfit,garden,back}:Props){
  const [scene,setScene]=useState<keyof typeof scenes>('Lake');
  const [pose,setPose]=useState<Pose>('wave');
  const [date]=useState(()=>new Date());
  const [dated,setDated]=useState(true);
  const [caption,setCaption]=useState('A little hello from '+name.slice(0,36));
  const [flower,setFlower]=useState<Flower|undefined>(()=>flowers.find(f=>garden.blooms[f]>0));
  const [status,setStatus]=useState('');
  const [ready,setReady]=useState(false);
  const [frame,setFrame]=useState<HTMLCanvasElement>();
  const output=useRef<HTMLCanvasElement>(null);
  const flowerRef=useRef<HTMLSpanElement>(null);
  const reaction=useMemo(()=>pose==='idle'?undefined:{activity:pose,start:performance.now()},[pose]);
  const receive=useCallback((source:HTMLCanvasElement)=>setFrame(source),[]);
  const backdrop=useMemo(()=>image(scenes[scene]).catch(()=>null),[scene]);
  useEffect(()=>{
    let stale=false;
    setStatus('');setReady(false);
    if(!frame)return;
    async function render(){
      const stamp=flowerRef.current?.querySelector('svg')?.cloneNode(true) as SVGSVGElement|undefined;
      if(stamp){stamp.setAttribute('width','256');stamp.setAttribute('height','256');}
      const src=stamp?'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(stamp)):'';
      const [bg,seal]=await Promise.all([backdrop,src?image(src):undefined]);
      if(stale||!output.current||!frame)return;
      if(!bg)throw new Error('Scene unavailable');
      paint(output.current,bg,frame,seal,caption,dated?date.toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}):'');
      setReady(true);
    }
    void render().catch(()=>{if(!stale)setStatus('Could not draw this card. Try another scene.');});
    return ()=>{stale=true;};
  },[frame,backdrop,caption,flower,dated,date]);

  async function share(copy:boolean){
    if(!output.current||!ready)return;
    try{
      // Keep both exports attached to the user gesture in the desktop WebView.
      const png=output.current.toDataURL('image/png');
      if(copy){
        const binary=atob(png.slice(png.indexOf(',')+1));
        const blob=new Blob([Uint8Array.from(binary,c=>c.charCodeAt(0))],{type:'image/png'});
        await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
        setStatus('Image copied.');
      }else{
        const link=document.createElement('a');
        link.download=postcardName(name,date);
        link.href=png;
        link.click();
        setStatus('PNG download requested.');
      }
    }catch{setStatus(copy?'Could not copy the image. Try Save PNG.':'Could not create this PNG.');}
  }
  return <section className="home-page postcard">
    <div className="home-heading"><h2>Postcard</h2><button onClick={back}>Back to diary</button></div>
    <div hidden>
      <Mascot key={pose} size="call" character={character} emotion="happy" isSpeaking={false}
        motionMode="still" reaction={reaction} outfit={outfit} onStillFrame={receive}/>
      <span ref={flowerRef}>{flower && <GardenFlower seed={flower} growth={3}/>}</span>
    </div>
    <canvas ref={output} width="1000" height="800" aria-label="Postcard preview"/>
    <div className="card-picks" role="group" aria-label="Backdrop">
      {(Object.keys(scenes) as (keyof typeof scenes)[]).map(s=><button key={s} aria-pressed={s===scene} onClick={()=>setScene(s)}>{s}</button>)}
    </div>
    <div className="card-picks" role="group" aria-label="Pose">
      {poses.map((p,i)=><button key={p} aria-pressed={p===pose} onClick={()=>{
        if(p!==pose){setReady(false);setFrame(undefined);setPose(p);}
      }}>{['Wave','Read','Blush','Smile'][i]}</button>)}
    </div>
    <input type="text" aria-label="Postcard caption" maxLength={100} placeholder="Write a caption" value={caption} onChange={e=>setCaption(e.target.value)}/>
    <div className="card-options">
      <select aria-label="Postage stamp" value={flower??''} onChange={e=>setFlower(e.target.value as Flower||undefined)}>
        <option value="">Star stamp</option>
        {flowers.filter(f=>garden.blooms[f]).map(f=><option key={f} value={f}>{f[0].toUpperCase()+f.slice(1)} stamp</option>)}
      </select>
      <label><input type="checkbox" checked={dated} onChange={e=>setDated(e.target.checked)}/> Date</label>
    </div>
    <div className="card-picks">
      <button disabled={!ready} onClick={()=>void share(true)}>Copy image</button>
      <button disabled={!ready} className="card-save" onClick={()=>void share(false)}>Save PNG</button>
    </div>
    <small role="status">{status||(!flowers.some(f=>garden.blooms[f]) && 'Garden flowers unlock stamps.')}</small>
  </section>;
}
