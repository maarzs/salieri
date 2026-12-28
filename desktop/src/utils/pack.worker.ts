import { packPocket } from './pocketFiles';

// ZIP compression runs off the animation thread. File objects are cloned by
// the webview, with no disk paths, server, or persistent cache involved.
self.onmessage=async ({data}:MessageEvent<File[]>)=>{
  try{ self.postMessage(await packPocket(data)); }
  catch(e){ self.postMessage(e instanceof Error?e.message:'Unable to pack these files.'); }
};
