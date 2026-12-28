import test from 'node:test';
import assert from 'node:assert/strict';
import {chatAnswer,scopeRefusal} from '../src/chat.mjs';
import {createCourseLoader} from '../src/course-context.mjs';
import {createGateway} from '../src/gateway.mjs';

const ACC='11111111-1111-4111-8111-111111111111',COURSE='22222222-2222-4222-8222-222222222222',ENR='44444444-4444-4444-8444-444444444444',L1='66666666-6666-4666-8666-666666666666';
const model=value=>async(url,options)=>new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({answerType:'general',sourceIds:[],...value})}]}}]}));
const course={id:COURSE,access:'enrolled',title:'تصميم شعار',description:'d',objectives:['o'],sections:[{title:'s',lessons:[{title:'البحث',type:'article',text:'نكتب كلمات تصف العلامة'}]}],tasks:[]};
const options=fetcher=>({apiKey:'k',model:'gemini-test',retriever:async()=>[],fetcher});

test('signed-in assistant without a course refuses general questions with a fixed message',async()=>{
  let system;
  const result=await chatAnswer({message:'ما عاصمة فرنسا؟',language:'ar'},options(async(url,o)=>{system=JSON.parse(o.body).systemInstruction.parts[0].text;return model({inScope:false,answer:'باريس'})();}));
  assert.equal(result.inScope,false);assert.equal(result.answer,scopeRefusal('ar'));assert.ok(!result.answer.includes('باريس'));
  assert.match(system,/NOT a general-purpose assistant/);
});
test('platform questions stay answered without a course',async()=>{
  const result=await chatAnswer({message:'كم تكلفة الدورة؟',language:'ar'},options(model({inScope:true,answer:'20 نقطة'})));
  assert.equal(result.answer,'20 نقطة');assert.equal(result.inScope,true);
});
test('course mode sends the course content and refuses unrelated questions naming the course',async()=>{
  let input,system;
  const refused=await chatAnswer({message:'اكتب لي قصيدة',language:'ar',course},options(async(url,o)=>{const b=JSON.parse(o.body);system=b.systemInstruction.parts[0].text;input=JSON.parse(b.contents[0].parts[0].text);return model({inScope:false,answer:'قصيدة'})();}));
  assert.equal(input.course.title,'تصميم شعار');assert.equal(input.course.sections[0].lessons[0].text,'نكتب كلمات تصف العلامة');
  assert.match(system,/ONE course/);assert.equal(refused.inScope,false);assert.ok(refused.answer.includes('«تصميم شعار»'));
  const answered=await chatAnswer({message:'كيف أبدأ البحث؟',language:'ar',course},options(model({inScope:true,answer:'ابدأ بكتابة كلمات'})));
  assert.equal(answered.answer,'ابدأ بكتابة كلمات');assert.equal(answered.courseTitle,'تصميم شعار');
});
test('unavailable course content does not open general chat',async()=>{
  let system;
  await chatAnswer({message:'x',language:'en',course:{unavailable:true}},options(async(url,o)=>{system=JSON.parse(o.body).systemInstruction.parts[0].text;return model({inScope:true,answer:'reopen'})();}));
  assert.match(system,/could not be loaded/);
});

function backend(calls){
  return async(url,options)=>{
    calls.push({url,cookie:options.headers.Cookie});
    const json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
    if(url.endsWith(`/me/enrollments/${ENR}/learning`))return json({accountId:ACC,courseId:COURSE,titleAr:'تصميم شعار',sections:[{titleAr:'القسم',lessons:[{id:L1,titleAr:'البحث',contentType:'article'}]}]});
    if(url.endsWith(`/learning/lessons/${L1}`))return json({accountId:ACC,descriptionAr:'نكتب كلمات تصف العلامة'});
    if(url.endsWith(`/me/enrollments/${ENR}/tasks`))return json({accountId:ACC,items:[{titleAr:'شعار',descriptionAr:'صمم',instructions:{ar:'ارسم'},requirements:[{ar:'ثلاث رسومات'}]}]});
    if(url.endsWith(`/api/courses/public/${COURSE}`))return json({titleAr:'تصميم شعار',descriptionAr:'وصف عام',objectives:[{ar:'هدف'}],instructor:{name:'مريم'},sections:[{titleAr:'القسم',lessons:[{titleAr:'البحث',contentType:'article'}]}]});
    return new Response('{}',{status:404});
  };
}
test('course loader reads lesson texts only for the verified enrolled caller and forwards only the identity cookie',async()=>{
  const calls=[],load=createCourseLoader('https://site.example/backend/auth/session',{fetcher:backend(calls)});
  const enrolled=await load({cookie:'Esham.Identity=abc; other=secret',accountId:ACC,enrollmentId:ENR,language:'ar'});
  assert.equal(enrolled.access,'enrolled');assert.equal(enrolled.sections[0].lessons[0].text,'نكتب كلمات تصف العلامة');
  assert.equal(enrolled.tasks[0].requirements[0],'ثلاث رسومات');assert.deepEqual(enrolled.objectives,['هدف']);
  assert.ok(calls.every(c=>c.url.startsWith('https://site.example/backend/')));
  assert.ok(calls.filter(c=>c.cookie).every(c=>c.cookie==='Esham.Identity=abc'));
  assert.equal(calls.find(c=>c.url.includes('/api/courses/public/')).cookie,undefined);
  const other=await load({cookie:'Esham.Identity=abc',accountId:'someone-else',enrollmentId:ENR,language:'ar'});
  assert.equal(other,null);
  const outline=await load({cookie:'',accountId:ACC,courseId:COURSE,language:'ar'});
  assert.equal(outline.access,'public');assert.equal(outline.sections[0].lessons[0].text,'');
});
test('gateway loads the course server-side and ignores course text sent by the browser',async()=>{
  const config={origin:'https://website.example',host:'website.example',sessionUrl:'https://account/session'};
  let seen,asked;
  const server=await createGateway({config,authenticate:async()=>({id:ACC,role:'learner'}),loadCatalog:async()=>[],
    loadCourse:async options=>{asked=options;return course;},
    assistantOptions:{apiKey:'test',answer:async body=>{seen=body;return {answer:'ok',sources:[],answerType:'general'};}}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;config.host=new URL(base).host;
  try{
    const headers={Host:config.host,Origin:config.origin,Cookie:'Esham.Identity=abc','Content-Type':'application/json','X-AI-Request':'esham-assistant'};
    const response=await fetch(base+'/assistant/chat',{method:'POST',headers,body:JSON.stringify({message:'سؤال',language:'ar',enrollmentId:ENR,course:{title:'forged',sections:[]}})});
    assert.equal(response.status,200);assert.equal(asked.enrollmentId,ENR);assert.equal(asked.accountId,ACC);assert.equal(seen.course.title,'تصميم شعار');
    await fetch(base+'/assistant/chat',{method:'POST',headers,body:JSON.stringify({message:'سؤال',language:'ar',course:{title:'forged',sections:[]}})});
    assert.equal(seen.course,undefined);
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test('instructors get course-authoring help while learners keep the website-only scope',async()=>{
  const systemFor=async account=>{let system;await chatAnswer({message:'اقترح لي أهداف ودروس لدورة تصوير للمبتدئين',language:'ar',account},options(async(url,o)=>{system=JSON.parse(o.body).systemInstruction.parts[0].text;return model({inScope:true,answer:'ok'})();}));return system;};
  for(const accountType of ['instructor','both'])assert.match(await systemFor({accountType}),/INSTRUCTOR AUTHORING/);
  assert.doesNotMatch(await systemFor({accountType:'learner'}),/INSTRUCTOR AUTHORING/);
  assert.doesNotMatch(await systemFor(undefined),/INSTRUCTOR AUTHORING/);
});
