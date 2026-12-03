import test from 'node:test';
import assert from 'node:assert/strict';
import {chatAnswer} from '../src/chat.mjs';
import {createAccountLoader} from '../src/account-context.mjs';
import {createGateway} from '../src/gateway.mjs';

const ACC='11111111-1111-4111-8111-111111111111',ENR='44444444-4444-4444-8444-444444444444',CERT='55555555-5555-4555-8555-555555555555';
const json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
function backend(calls,owner=ACC){
  return async(url,options)=>{
    calls.push({url,cookie:options.headers.Cookie});
    const path=new URL(url).pathname+new URL(url).search;
    if(path==='/backend/me/wallet')return json({accountId:owner,balance:35,earned:60,spent:25});
    if(path.startsWith('/backend/me/wallet/transactions'))return json({accountId:owner,items:[{id:'t',amount:-20,transactionType:'enrollment',courseTitleAr:'أساسيات Excel',createdAt:'2026-12-01T16:45:18Z'}],page:1,pageSize:8,totalCount:1});
    if(path.startsWith('/backend/me/enrollments?'))return json({accountId:owner,items:[{id:ENR,titleAr:'أساسيات Excel',instructorName:'جنى',status:'active',enrolledAt:'2026-12-01T16:45:18Z'}],totalCount:1});
    if(path===`/backend/me/enrollments/${ENR}/version-state`)return json({enrollmentId:ENR,progressPercentage:62.5,certificateId:null});
    if(path.startsWith('/backend/me/certificates'))return json({accountId:owner,items:[{id:CERT,verificationCode:'SECRETCODE',learnerNameSnapshot:'لينا',courseTitleSnapshotAr:'Word',instructorNameSnapshot:'جنى',status:'issued',issuedAt:'2026-11-01T00:00:00Z'}]});
    if(path==='/backend/me/notifications/unread-count')return json({accountId:owner,unreadCount:3});
    if(path.startsWith('/backend/me/notifications?'))return json({accountId:owner,items:[{titleAr:'شهادة',messageAr:'أصبحت متاحة',createdAt:'2026-12-01T00:00:00Z',isRead:false}]});
    if(path==='/backend/me/enrollments/purchase-availability')return json({accountId:owner,enabled:true,cost:20});
    if(path.startsWith('/backend/me/wallet/teaching-summary'))return json({accountId:owner,items:[],totalEarned:40});
    if(path==='/backend/api/courses/mine')return json([{courseId:'c',titleAr:'تصميم',reviewStatus:'approved',publishedVersionId:ENR}]);
    return new Response('{}',{status:404});
  };
}

test('account loader reads the caller\'s own live data with only the identity cookie',async()=>{
  const calls=[],load=createAccountLoader('https://site.example/backend/auth/session',{fetcher:backend(calls)});
  const account=await load({cookie:'Esham.Identity=abc; other=secret',accountId:ACC,roles:['Learner','Instructor'],language:'ar'});
  assert.deepEqual(account.wallet,{balance:35,earnedTotal:60,spentTotal:25});
  assert.equal(account.enrollmentCostPoints,20);
  assert.equal(account.enrollments.items[0].course,'أساسيات Excel');assert.equal(account.enrollments.items[0].progressPercent,63);
  assert.equal(account.certificates[0].course,'Word');assert.equal(account.notifications.unread,3);
  assert.equal(account.teaching.pointsEarnedFromTeaching,40);assert.equal(account.teaching.courses[0].published,true);
  assert.ok(!JSON.stringify(account).includes('SECRETCODE'),'verification codes are not sent to the model');
  assert.ok(!JSON.stringify(account).includes(ENR),'internal IDs are not sent to the model');
  assert.ok(calls.every(c=>c.url.startsWith('https://site.example/backend/')&&c.cookie==='Esham.Identity=abc'));
});
test('account loader drops data that belongs to another account and skips teaching data for learners',async()=>{
  const calls=[],load=createAccountLoader('https://site.example/backend/auth/session',{fetcher:backend(calls,'someone-else')});
  assert.equal(await load({cookie:'Esham.Identity=abc',accountId:ACC,roles:['Learner'],language:'ar'}),null);
  assert.ok(!calls.some(c=>c.url.includes('teaching-summary')||c.url.includes('/courses/mine')));
  assert.equal(await load({cookie:'',accountId:ACC,roles:['Learner'],language:'ar'}),null);
});
test('the model receives the account data and answers with the actual balance',async()=>{
  let input,system;
  const fetcher=async(url,o)=>{const b=JSON.parse(o.body);system=b.systemInstruction.parts[0].text;input=JSON.parse(b.contents[0].parts[0].text);
    return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({inScope:true,answer:'رصيدك الحالي 35 نقطة.',sourceIds:[],answerType:'general'})}]}}]}));};
  const result=await chatAnswer({message:'كم رصيدي؟',language:'ar',account:{wallet:{balance:35}}},{apiKey:'k',model:'gemini-test',retriever:async()=>[],fetcher});
  assert.equal(input.account.wallet.balance,35);assert.match(system,/ACCOUNT DATA/);
  assert.equal(result.answer,'رصيدك الحالي 35 نقطة.');assert.equal(result.inScope,true);
});
test('gateway attaches the server-read account and ignores account data sent by the browser',async()=>{
  const config={origin:'https://website.example',host:'website.example',sessionUrl:'https://account/session'};
  let seen,asked;
  const server=await createGateway({config,authenticate:async()=>({id:ACC,role:'both'}),loadCatalog:async()=>[],
    loadAccount:async options=>{asked=options;return {wallet:{balance:35}};},
    assistantOptions:{apiKey:'test',answer:async body=>{seen=body;return {answer:'ok',sources:[],answerType:'general'};}}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;config.host=new URL(base).host;
  try{
    const headers={Host:config.host,Origin:config.origin,Cookie:'Esham.Identity=abc','Content-Type':'application/json','X-AI-Request':'esham-assistant'};
    const response=await fetch(base+'/assistant/chat',{method:'POST',headers,body:JSON.stringify({message:'كم رصيدي؟',language:'ar',account:{wallet:{balance:999999}}})});
    assert.equal(response.status,200);assert.equal(asked.accountId,ACC);assert.deepEqual(asked.roles,['Learner','Instructor']);
    assert.equal(seen.account.wallet.balance,35);
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
