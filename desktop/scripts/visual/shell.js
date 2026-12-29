// Synthetic bridge for the visual bundle. No filesystem, OS input or live backend.
import {version} from '../../package.json';
const params = new URLSearchParams(location.search);
export const character = params.get('character') || 'female';
export const phase = params.get('phase');
const today = '2026-05-08';
const config = {
  profiles:[{name:'Personal',model:'demo-model'}], profile_name:'Personal', model:'demo-model',
  provider:'openai',model_defaults:{openai:'demo-model'},first_run:params.has('first-run'),
  api_key_set:false,base_url:'',ollama_host:'',context_turns:10,monthly_budget:0,price_input:0,price_output:0,
  memory_model:'',mascot_character:character,theme:params.get('theme')||'forest',motion:params.has('animate')?'full':'still',
  mascot_size:184,personality_style:'',response_length:'normal',proactivity_level:'off',
  stt_model:'small',stt_language:'auto',stt_review:true,stt_denoise:true,stt_silence:900,stt_sensitivity:50,
  tts_enabled:true,tts_language:'en',tts_voice:'F4',tts_rate:'-5%',
  builtin_cards:{female:{name:'Salieri',avatar:'female',personality:'Dry wit, quietly caring.',traits:{},reactions:{}}},
  card_library:{active:-1,cards:[]},
  mic_input:'',desktop_awareness:false,quiet_start:'',quiet_end:'',local_only:false,
};
const schedule = {
  today, error:'',alerts:[], notes:[{id:1,content:'Use mint highlights for interactive controls.'}],
  tasks:['Review the sketches for the garden project','Send the team an update','Order supplies'].map((title,i)=>
    ({id:i+1,day:today,title,done:i===2})),
  routines:[
    {id:1,title:'Morning walk',cadence:'daily',due:false,done:true,streak:4,week:[true,true,false,true,true,true,true]},
    {id:2,title:'Read for twenty minutes',cadence:'weekdays',due:true,done:false,streak:2,week:[null,null,false,true,true,true,false]}],
  reminders:[{id:4,kind:'reminder',message:'Tea break',fire_at:Date.now()/1000+3600}],
};
const history = [
  ['What should I tackle first?', 'Start with the garden sketches. Set aside **25 minutes** to choose a layout, then write down what you want to change.'],
  ['Show my tasks for today.', 'Review the sketches for the garden project\nSend the team an update'],
].map(([user_message,response],i)=>({id:i+1,user_message,response,timestamp:Date.now()-60000*(2-i),source:i?'local':'ai'}));
let handler;
const onMessage = fn=>{ handler=fn; };
export const emit = frame=>handler(frame);
const send = msg=>{
  if(msg.type==='clipboard_tool'){
    window.visual.requests.push(msg);
    if(window.visual.delayClipboard) return true;
    queueMicrotask(()=>emit({type:'clipboard_result',id:msg.id,content:'Bring a notebook.'}));
    return true;
  }
  if(msg.type==='cancel_clipboard'){
    window.visual.cancelled=msg.id;
    return true;
  }
  if(msg.type==='voice_tools' && msg.action==='speakers'){
    queueMicrotask(()=>emit({type:'voice_tools',action:'speakers',request:msg.request,
      speakers:[{id:12,name:'Mika · Warm'},{id:34,name:'Sora · Quiet'}]}));
    return true;
  }
  if (msg.type==='update_settings') {
    Object.assign(config,msg.settings);
    queueMicrotask(()=>emit({type:'settings',settings:{...config},saved:true}));
    return;
  }
  const responses = {
    get_settings:{type:'settings',settings:config},
    organizer:{type:'organizer',board:schedule},
    list_reminders:{type:'reminders_list',reminders:[]},
    load_history:{type:'history',history:params.has('empty')?[]:history},
    list_microphones:{type:'microphones',inputs:['USB microphone','Built-in array']},
    get_memories:{type:'memories',memories:[{id:1,category:'note',content:'I like morning walks.'}]},
    voice_tools:{type:'voice_tools',action:'inventory',models:{small:486000000}},
  };
  if (responses[msg.type]) queueMicrotask(()=>emit(responses[msg.type]));
  return true;
};
window.visual = {emit,schedule,requests:[],resizeMascot:size=>emit({type:'settings',settings:{...config,mascot_size:size}}),theme:theme=>emit({type:'settings',settings:{...config,theme}})};
export const useBackend=()=>({connectionState:'connected',serverVersion:version,send,onMessage,lastPong:null});
export const invoke=async name=>name==='companion_bounds'?
  {x:100,y:100,w:380,h:404,left:0,top:0,width:1600,height:1000,ledge:[100,430,900],...window.visualBounds}:
  name==='get_backend_status'?{running:true,port:9876}:false;
export const listen=async()=>()=>{};
export const getCurrentWindow=()=>({onFocusChanged:async()=>()=>{},outerPosition:async()=>({x:0,y:0}),setPosition:async pos=>{window.lastMove=pos}});
