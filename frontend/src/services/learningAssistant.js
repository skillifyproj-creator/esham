import { aiEndpoint } from './aiEndpoint.js';
export const assistantBase = aiEndpoint(import.meta.env?.VITE_ASSISTANT_API_URL, import.meta.env?.DEV, 8001);
export function publicCatalog(catalog) {
  return catalog.slice(0,200).map(({id,title,description,category,tags,level,status})=>({id,title,description,category,tags,level,status}));
}
export function safeAssistantSource(s) {
  if(!s||typeof s.id!=='string'||typeof s.title!=='string'||typeof s.url!=='string')return false;
  if(s.source==='external'){try{const u=new URL(s.url);return u.protocol==='https:'&&u.hostname==='www.coursera.org'&&!u.username&&!u.password&&s.id.startsWith('coursera:');}catch{return false;}}
  return ['platform','platform-course'].includes(s.source)&&/^\/(courses(?:\/[a-zA-Z0-9_-]+)?|help\/(terms|privacy|guidelines|support))$/.test(s.url);
}
// The free AI host sleeps when idle; the first request after that can fail while it starts.
// Opening the assistant pings its health route so it is awake by the time the user asks.
let wakeUp=null,wokenAt=0;
export function wakeAssistant({base=assistantBase,fetcher=fetch}={}) {
  if(!base)return Promise.resolve(false);
  if(wakeUp&&Date.now()-wokenAt<5*60*1000)return wakeUp;
  wokenAt=Date.now();
  wakeUp=fetcher(`${base}/health`,{method:'GET',cache:'no-store',signal:AbortSignal.timeout?.(90000)}).then(r=>r.ok).catch(()=>false).then(ok=>{if(!ok)wakeUp=null;return ok;});
  return wakeUp;
}
// Only a missing or non-JSON reply, or a gateway/proxy failure, is worth one retry; answers and refusals are not.
const transient=error=>error instanceof TypeError||['assistant-unavailable','assistant-proxy'].includes(error?.message);
export async function assistantRequest(path,payload,{signal,accountId,base=assistantBase,fetcher=fetch,retries=1}={}) {
  if(!base)throw new Error('assistant-unavailable');
  const controller=new AbortController(),abort=()=>controller.abort();
  signal?.addEventListener('abort',abort,{once:true});
  const timeout=setTimeout(()=>controller.abort(),95000);
  const attempt=async()=>{
    const response=await fetcher(`${base}${path}`,{method:'POST',credentials:'include',signal:controller.signal,headers:{'Content-Type':'application/json','X-AI-Request':'esham-assistant',...(accountId ? {'X-Esham-Account-Id':accountId} : {})},body:JSON.stringify(payload)});
    let value;
    try { value=await response.json(); } catch { throw new Error('assistant-proxy'); }
    if(!response.ok)throw new Error(/^assistant-[a-z-]+$/.test(value?.error)?value.error:[502,503,504].includes(response.status)?'assistant-proxy':'assistant-unavailable');
    if(path==='/chat'){
      if(typeof value.answer!=='string'||!value.answer.trim()||value.answer.length>12000||!['general','grounded','mixed'].includes(value.answerType)||!Array.isArray(value.sources)||value.sources.length>12||value.sources.some(s=>!safeAssistantSource(s)))throw new Error('assistant-result');
    }else if(!Array.isArray(value.items)||value.items.length>5||value.items.some(s=>!safeAssistantSource(s)))throw new Error('assistant-result');
    return value;
  };
  try{
    if(signal?.aborted)abort();
    for(let left=retries;;left--){
      try{return await attempt();}
      catch(e){
        if(left<=0||controller.signal.aborted||!transient(e))throw e;
        // Wait for the service to finish starting, then ask once more within the same time limit.
        wakeUp=null;await wakeAssistant({base,fetcher});
      }
    }
  }catch(e){if(signal?.aborted)throw new DOMException('Cancelled','AbortError');if(controller.signal.aborted)throw new Error('assistant-timeout');throw e.message==='assistant-proxy'?new Error('assistant-unavailable'):e;}
  finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort);}
}
