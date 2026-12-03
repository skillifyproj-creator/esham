import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createAssistantServer } from './assistant-server.mjs';
import { createReviewServer } from './server.mjs';
import {guestHelp} from './guest-help.mjs';
import {backendCatalog} from './catalog.mjs';

export function gatewayConfig(env=process.env) {
  const origin=new URL(env.PUBLIC_ORIGIN || '');
  const session=new URL(env.BACKEND_SESSION_URL || '');
  if(origin.protocol!=='https:' || origin.origin!==env.PUBLIC_ORIGIN || origin.username || origin.password) throw Error('PUBLIC_ORIGIN must be an HTTPS origin');
  if(session.username || session.password || session.search || session.hash ||
    (session.protocol!=='https:' && !(session.protocol==='http:' && (['127.0.0.1','localhost'].includes(session.hostname) || env.ALLOW_INTERNAL_HTTP==='true')))) throw Error('BACKEND_SESSION_URL must use HTTPS or explicitly trusted internal HTTP');
  // The service's own public host (Render sets RENDER_EXTERNAL_HOSTNAME): the website proxy forwards /ai/* to it.
  const hosts=[origin.host,...[env.RENDER_EXTERNAL_HOSTNAME,...(env.GATEWAY_HOSTS||'').split(',')].map(x=>x?.trim().toLowerCase()).filter(Boolean)];
  return {origin:origin.origin,host:origin.host,hosts:[...new Set(hosts)],sessionUrl:session.href};
}
import { identityCookie } from './identity-cookie.mjs';
import { createAccountLoader } from './account-context.mjs';
import { createCourseLoader, isGuid } from './course-context.mjs';
export { identityCookie };
// Use an existing server-owned cookie session. No keys, tokens or local profile claims from the frontend.
export async function verifySession(cookie, sessionUrl, fetcher=fetch, {signal}={}) {
  const selected=identityCookie(cookie);
  if(!selected) return null;
  const timeout=AbortSignal.timeout(5000);
  const response=await fetcher(sessionUrl,{headers:{Cookie:selected,Accept:'application/json'},redirect:'error',signal:signal?AbortSignal.any([signal,timeout]):timeout});
  if(response.status===401 || response.status===403)return null;
  if(!response.ok)throw Error('session-service');
  const result=await response.json(),profile=result?.profile;
  if(result.onboardingRequired || !profile || typeof profile.id!=='string' || !profile.id || !Array.isArray(profile.roles))return null;
  const learner=profile.roles.includes('Learner'),instructor=profile.roles.includes('Instructor');
  return {id:profile.id,role:learner&&instructor?'both':instructor?'instructor':learner?'learner':'account'};
}
export async function createGateway({config,assistantOptions={},videoOptions={},authenticate=verifySession,loadCatalog,loadCourse,loadAccount}={}) {
  if(!config)config=gatewayConfig();
  loadCatalog ||= backendCatalog(config.sessionUrl);
  loadCourse ||= createCourseLoader(config.sessionUrl);
  loadAccount ||= createAccountLoader(config.sessionUrl);
  const assistant=createAssistantServer({...assistantOptions,allowedOrigins:['http://127.0.0.1:5174']}),video=createReviewServer({...videoOptions,allowedOrigins:['http://127.0.0.1:5174']});
  const listen=server=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>{server.off('error',reject);resolve(server.address().port);});});
  let assistantPort,videoPort;
  try { assistantPort=await listen(assistant);videoPort=await listen(video); }
  catch(error){assistant.close();video.close();throw error;}
  const users=new Map(),jobs=new Map();let active=0;
  // Video reviews can outlast a website proxy's request timeout (e.g. ~26s on Netlify rewrites).
  // With X-Review-Mode: async the upload is accepted at once and the browser polls /video/review/status.
  const JOB_TTL=10*60*1000;
  const sweepJobs=()=>{const now=Date.now();for(const[k,v]of jobs)if(v.expires<=now)jobs.delete(k);};
  const runJob=(job,headers,body)=>{
    const finish=(statusCode,payload)=>{if(job.status!=='pending')return;job.status='done';job.statusCode=statusCode;job.body=payload;job.expires=Date.now()+JOB_TTL;};
    const request=http.request({host:'127.0.0.1',port:videoPort,path:'/video/review',method:'POST',headers:{...headers,'Content-Length':body.length}},response=>{
      const chunks=[];response.on('data',chunk=>chunks.push(chunk));
      response.on('end',()=>{let payload;try{payload=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{payload={error:'screening-service'};}finish(response.statusCode,payload);});
      response.on('error',()=>finish(502,{error:'screening-unavailable'}));
    });
    request.on('error',()=>finish(502,{error:'screening-unavailable'}));
    request.setTimeout(150000,()=>{request.destroy();finish(504,{error:'screening-timeout'});});
    request.end(body);
  };
  const gateway=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    const reply=(status,error)=>{if(!res.destroyed){res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(typeof error==='string'?{error}:error));}};
    const path=req.url;
    // Health probes do not expose provider/model names or user data and cannot invoke a paid model.
    // They are answered before the host check so the hosting platform's internal probe succeeds.
    if(req.method==='GET'&&['/health','/assistant/health'].includes(path))return reply(200,{configured:path==='/health'?Boolean(videoOptions.apiKey??process.env.GEMINI_API_KEY):Boolean(assistantOptions.apiKey??(process.env.CHAT_PROVIDER==='deepseek'?process.env.DEEPSEEK_API_KEY:process.env.GEMINI_API_KEY)),mode:'authenticated-gateway'});
    if(!(config.hosts||[config.host]).includes(String(req.headers.host||'').toLowerCase()))return reply(403,'assistant-origin');
    if(!['/assistant/chat','/assistant/recommendations','/video/review','/video/review/status'].includes(path))return reply(404,'not-found');
    if(req.headers.origin!==config.origin || req.headers['sec-fetch-site']==='cross-site')return reply(403,'assistant-origin');
    res.setHeader('Access-Control-Allow-Origin',config.origin);res.setHeader('Access-Control-Allow-Credentials','true');res.setHeader('Vary','Origin');
    res.setHeader('Access-Control-Allow-Methods','POST,OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type,X-AI-Request,X-Media-Id,X-Video-Duration,X-Review-Consent,X-Review-Mode,X-Esham-Account-Id');
    if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
    if(req.method!=='POST')return reply(405,'not-found');
    const isStatus=path==='/video/review/status',isVideo=path==='/video/review'||isStatus,prefix=isVideo?'screening':'assistant';
    if(active>=20)return reply(429,`${prefix}-rate-limit`);
    active++;
    let upstream;
    const cancellation=new AbortController();
    const close=()=>{cancellation.abort();upstream?.destroy();};
    res.on('close',close);req.on('aborted',close);
    try {
      if(req.aborted||res.destroyed)close();
      if(cancellation.signal.aborted)return;
      const identity=await authenticate(req.headers.cookie,config.sessionUrl,undefined,{signal:cancellation.signal});
      if(cancellation.signal.aborted)return;
      if(req.headers['x-esham-account-id'] && req.headers['x-esham-account-id'] !== (identity?.id || 'guest'))return reply(409,'assistant-account-changed');
      if(!identity&&isVideo)return reply(401,'screening-unauthorized');
      if(isVideo&&!['instructor','both'].includes(identity.role))return reply(403,'screening-forbidden');
      if(isStatus){
        let size=0;const chunks=[];
        for await(const chunk of req){size+=chunk.length;if(size>1024)return reply(400,'screening-job');chunks.push(chunk);}
        let jobId;try{jobId=JSON.parse(Buffer.concat(chunks).toString('utf8'))?.jobId;}catch{return reply(400,'screening-job');}
        sweepJobs();const job=typeof jobId==='string'?jobs.get(jobId):null;
        if(!job||job.owner!==identity.id)return reply(404,'screening-job');
        if(job.status==='pending')return reply(200,{state:'pending'});
        return reply(job.statusCode,job.body);
      }
      const now=Date.now();for(const[k,v]of users)if(v.until<=now)users.delete(k);
      const userKey=identity?`user:${identity.id}`:'anonymous';
      if(users.size>=10000&&!users.has(userKey))return reply(429,`${prefix}-rate-limit`);
      const usage=users.get(userKey)||{until:now+60000,chat:0,video:0},kind=isVideo?'video':'chat';
      if(usage[kind]>=(isVideo?3:identity?10:30))return reply(429,`${prefix}-rate-limit`);
      usage[kind]++;users.set(userKey,usage);
      const headers={Origin:'http://127.0.0.1:5174'};
      for(const key of ['content-type','x-ai-request','x-media-id','x-video-duration','x-review-consent'])if(req.headers[key])headers[key]=req.headers[key];
      let body;
      if(!isVideo){
        let size=0;const chunks=[];
        for await(const chunk of req){size+=chunk.length;if(size>4*1024*1024)return reply(413,'assistant-size');chunks.push(chunk);}
        try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return reply(400,'assistant-input');}
        if(!body||typeof body!=='object'||Array.isArray(body))return reply(400,'assistant-input');
        if(!identity){
          if(body.document||body.image)return reply(401,'assistant-unauthorized');
          if(!['ar','en'].includes(body.language)||typeof body.message!=='string'||!body.message.trim()||body.message.length>2000)return reply(400,'assistant-input');
          if(path!=='/assistant/chat')return reply(401,'assistant-unauthorized');
          return reply(200,guestHelp(body.message,body.language));
        }
        // Catalog comes only from the trusted backend. Client roles/owners are never forwarded.
        const {message,language,history,document,image,query,interests,scope,exclude,level,courseId,enrollmentId}=body;
        // The caller's own account summary (balance, enrollments, progress, certificates…), read with their session.
        const roles=identity.role==='both'?['Learner','Instructor']:identity.role==='instructor'?['Instructor']:identity.role==='learner'?['Learner']:[];
        const accountRequest=path==='/assistant/chat'?loadAccount({cookie:req.headers.cookie,accountId:identity.id,roles,language:language==='en'?'en':'ar',signal:cancellation.signal}).catch(()=>null):null;
        // Course content is loaded here with the caller's own session; browser-supplied course text is never accepted.
        let course;
        if(path==='/assistant/chat'&&(isGuid(courseId)||isGuid(enrollmentId))){
          let loaded=null;
          try{loaded=await loadCourse({cookie:req.headers.cookie,accountId:identity.id,courseId:isGuid(courseId)?courseId:undefined,enrollmentId:isGuid(enrollmentId)?enrollmentId:undefined,language:language==='en'?'en':'ar',signal:cancellation.signal});}catch{loaded=null;}
          if(cancellation.signal.aborted)return;
          course=loaded||{unavailable:true};
        }
        let account;
        if(accountRequest){account=(await accountRequest)||{unavailable:true};if(cancellation.signal.aborted)return;}
        body=Buffer.from(JSON.stringify({message,language,history,document,image,query,interests,scope,exclude,level,...(course?{course}:{}),...(account?{account}:{}),catalog:await loadCatalog()}));headers['Content-Length']=body.length;
      }else if(Number(req.headers['content-length'])>20*1024*1024)return reply(413,'screening-cloud-size');
      else if(req.headers['x-review-mode']==='async'){
        let size=0;const chunks=[];
        for await(const chunk of req){size+=chunk.length;if(size>20*1024*1024)return reply(413,'screening-cloud-size');chunks.push(chunk);}
        if(cancellation.signal.aborted)return;
        sweepJobs();
        if(jobs.size>=200)return reply(429,'screening-rate-limit');
        const job={id:randomUUID(),owner:identity.id,status:'pending',expires:Date.now()+JOB_TTL};
        jobs.set(job.id,job);runJob(job,headers,Buffer.concat(chunks));
        return reply(202,{state:'pending',jobId:job.id});
      }
      // The catalog refresh is shared and deliberately not bound to a caller's cancellation.
      // Check again after every asynchronous preflight stage and before creating upstream work.
      if(cancellation.signal.aborted||req.aborted||res.destroyed)return;
      await new Promise(resolve=>{
        upstream=http.request({host:'127.0.0.1',port:isVideo?videoPort:assistantPort,path:isVideo?path:path.replace('/assistant',''),method:'POST',headers},response=>{
          if(res.destroyed){response.destroy();return resolve();}
          res.writeHead(response.statusCode,{'Content-Type':'application/json'});response.pipe(res);response.on('end',resolve);response.on('error',()=>{res.destroy();resolve();});
        });
        upstream.on('error',()=>{reply(502,`${prefix}-unavailable`);resolve();});
        upstream.setTimeout(isVideo?130000:100000,()=>upstream.destroy());
        if(body)upstream.end(body);else req.pipe(upstream);
      });
    }catch {reply(503,`${prefix}-unavailable`);}
    finally {active--;res.off('close',close);req.off('aborted',close);}
  });
  gateway.requestTimeout=140000;gateway.headersTimeout=10000;
  gateway.on('close',()=>{assistant.closeAllConnections();assistant.close();video.closeAllConnections();video.close();});
  return gateway;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try {
    const server=await createGateway();
    server.on('error',()=>{console.error('AI gateway failed to start; check the port and configuration.');process.exit(1);});
    server.listen(Number(process.env.GATEWAY_PORT||(process.env.NODE_ENV==='production'?process.env.PORT:undefined)||8080),'0.0.0.0',()=>console.log('Authenticated AI gateway started.'));
    for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{server.close();setTimeout(()=>process.exit(0),10000).unref();});
  }catch{console.error('AI gateway configuration failed. Check PUBLIC_ORIGIN, BACKEND_SESSION_URL and server catalog.');process.exitCode=1;}
}
