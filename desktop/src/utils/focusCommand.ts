export type FocusCommand =
  | {kind:'start'; minutes:number}
  | {kind:'pause'|'resume'|'stop'|'status'|'range'};

// Only claim an explicit focus request. Ordinary timers belong to the planner.
export function focusCommand(input:string):FocusCommand|null {
  const text=input.normalize('NFKC').toLowerCase().trim().replace(/’/g,"'").replace(/\s+/g,' ')
    .replace(/[.!?]+$/,'').replace(/^salieri,? /,'')
    .replace(/^(?:please|tolong|(?:can|could|would) you(?: please)?|let's|ayo)[, ]+/, '')
    .replace(/,? (?:please|dong|ya)$/,'');
  if (/^(?:how much focus time is left|how long is left on (?:my |the )?focus timer|focus status|status fokus|sisa waktu fokus|berapa sisa waktu fokus)$/.test(text)) return {kind:'status'};
  const manage=text.match(/^(pause|resume|continue|stop|cancel|end|jeda|lanjutkan|lanjut|hentikan|akhiri|batal) (?:(?:the|my|sesi) )?(?:focus|pomodoro|fokus)(?: session| timer)?$/);
  if (manage) {
    if (/^(pause|jeda)$/.test(manage[1])) return {kind:'pause'};
    if (/^(resume|continue|lanjutkan|lanjut)$/.test(manage[1])) return {kind:'resume'};
    return {kind:'stop'};
  }
  const direct=text.replace(/^(?:start|begin|mulai)(?: a| an| sesi)? /,'');
  const noun=direct.match(/^(.+?) (?:focus(?: session| timer)?|pomodoro|fokus)$/);
  const verb=direct.match(/^(?:(?:work|study|focus) (?:with me|beside me|together)|focus(?: session| timer)?|fokus|pomodoro)(?: (?:for |selama )?(.+))?$/);
  if (!noun && !verb) return null;
  const duration=verb ? verb[1] : noun?.[1];
  if (!duration) return {kind:'start',minutes:25};
  if (/^(?:half an hour|setengah jam)$/.test(duration)) return {kind:'start',minutes:30};
  if (/^(?:one hour|an hour|sejam)$/.test(duration)) return {kind:'start',minutes:60};
  const parts=duration.match(/^(\d+)[ -]?(m|min(?:ute)?s?|menit|h|hrs?|hours?|jam)$/);
  if (!parts) return null;
  const minutes=Number(parts[1]) * (/^(h|jam)/.test(parts[2]) ? 60 : 1);
  return minutes>0 && minutes<=180 ? {kind:'start',minutes} : {kind:'range'};
}
