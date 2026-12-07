import test from 'node:test';
import assert from 'node:assert/strict';
import {assistantScope} from '../src/services/assistantScope.js';
import {ownedRecommendationExclusions,recommendationCatalogRevision} from '../src/services/recommendationSelections.js';
import {assistantRequest} from '../src/services/learningAssistant.js';
const guid=n=>`c6666666-1111-4444-8888-${String(n).padStart(12,'0')}`;
test('unchanged IDs do not hide metadata, ownership, publication or ranking revisions',()=>{
 const course={id:guid(1),publishedVersionId:guid(2),instructorId:'A',category:guid(3),level:'beginner',title:{en:'Old'},description:{en:'Description'},status:'published',rating:4,tags:['old']};
 const before=recommendationCatalogRevision([course]);
 for(const change of [{publishedVersionId:guid(4)},{instructorId:'B'},{category:guid(5)},{level:'advanced'},{title:{en:'New'}},{status:'draft'},{description:{en:'Changed'}},{rating:5},{tags:['new']}])assert.notEqual(recommendationCatalogRevision([{...course,...change}]),before);
 assert.equal(recommendationCatalogRevision([JSON.parse(JSON.stringify(course))]),before);
 assert.equal(recommendationCatalogRevision([course,{id:guid(9),title:{en:'Next'}}]),recommendationCatalogRevision([{title:{en:'Next'},id:guid(9)},course]));
});
test('assistant scope rejects delayed responses across logout and A to B to A switches',()=>{
 let live={accountId:'A',generation:1};const scope=assistantScope({session:{profile:{id:'A'}},sessionGeneration:1,getSessionIdentity:()=>live});
 assert.ok(scope.current());live={accountId:'B',generation:2};assert.equal(scope.current(),false);
 live={accountId:'A',generation:3};assert.equal(scope.current(),false);live={accountId:null,generation:4};assert.equal(scope.current(),false);
});
test('assistant requests announce guest until onboarding is finished, matching the gateway',()=>{
 const live=()=>({accountId:'A',generation:1});
 const pending=assistantScope({session:{profile:{id:'A'},onboardingRequired:true},sessionGeneration:1,getSessionIdentity:live});
 assert.equal(pending.accountId,'guest');assert.ok(pending.current());
 assert.equal(assistantScope({session:{profile:{id:'A'},onboardingRequired:false},sessionGeneration:1,getSessionIdentity:live}).accountId,'A');
 assert.equal(assistantScope({session:null,sessionGeneration:1,getSessionIdentity:()=>({accountId:null,generation:1})}).accountId,'guest');
});
test('recommendation exclusions enumerate all owned pages and fail closed when bounded coverage is incomplete',async()=>{
 const calls=[];const load=async(id,page)=>{assert.equal(id,'A');calls.push(page);return {items:[{courseId:guid(page+1)}],pageSize:1,totalCount:3};};
 assert.deepEqual(await ownedRecommendationExclusions('A',guid(1),load),[guid(1),guid(2),guid(3),guid(4)]);assert.deepEqual(calls,[1,2,3]);
 assert.ok((await ownedRecommendationExclusions('A',guid(1),load,[guid(9)])).includes(guid(9)));
 await assert.rejects(()=>ownedRecommendationExclusions('A',guid(1),async()=>({items:[],pageSize:20,totalCount:201})),/exclusion-limit/);
 await assert.rejects(()=>ownedRecommendationExclusions('A','index-1',load),/input/);
});
test('AI requests bind the originating account, include cookies and preserve cancellation/errors',async()=>{
 await assistantRequest('/chat',{message:'hello',language:'en'},{base:'/ai/assistant',accountId:'A',fetcher:async(url,options)=>{
  assert.equal(options.headers['X-Esham-Account-Id'],'A');assert.equal(options.credentials,'include');return new Response(JSON.stringify({answer:'ok',sources:[],answerType:'general'}));
 }});
 await assert.rejects(()=>assistantRequest('/chat',{}, {base:'/ai/assistant',fetcher:async()=>new Response(JSON.stringify({error:'assistant-account-changed'}),{status:409})}),/account-changed/);
 const controller=new AbortController();controller.abort();await assert.rejects(()=>assistantRequest('/chat',{}, {base:'/ai/assistant',signal:controller.signal,fetcher:async(url,options)=>{if(options.signal.aborted)throw new DOMException('Cancelled','AbortError');}}),{name:'AbortError'});
});
test('the assistant tells guests to sign in and unfinished accounts to finish setup instead of failing',async()=>{
 const {assistantAccess,assistantNotice,assistantErrorReason}=await import('../src/services/assistantAccess.js');
 assert.equal(assistantAccess(null),'guest');assert.equal(assistantAccess({profile:null}),'guest');
 assert.equal(assistantAccess({profile:{id:'A'},onboardingRequired:true}),'onboarding');
 assert.equal(assistantAccess({profile:{id:'A'},onboardingRequired:false}),'ready');
 assert.deepEqual(assistantNotice('guest','ar').links.map(l=>l.href),['/login','/signup']);
 assert.match(assistantNotice('guest','ar').body,/سجّل الدخول/);
 assert.deepEqual(assistantNotice('onboarding','en').links.map(l=>l.href),['/onboarding/role']);
 assert.equal(assistantNotice('ready','ar'),null);
 for(const code of ['assistant-account-changed','assistant-rate-limit','assistant-unauthorized','assistant-proxy','assistant-provider-balance','Failed to fetch','image-size','document-format'])
  assert.ok(assistantErrorReason(code,'ar')?.text,code);
 assert.equal(assistantErrorReason('assistant-unauthorized','en').link,'/login');
 assert.equal(assistantErrorReason('something-unknown','ar'),null);
});
test('questions answered only by a sign-in or setup notice are not kept in saved history',async()=>{
 const {cleanSessions}=await import('../src/services/assistantSessions.js');
 const [kept]=cleanSessions([{id:'s',updated:1,messages:[{id:'1',role:'user',text:'q1',blocked:true},{id:'2',role:'assistant',kind:'notice',access:'guest',text:''},{id:'3',role:'user',text:'q2'},{id:'4',role:'assistant',kind:'answer',text:'a2'}]}]);
 assert.deepEqual(kept.messages.map(m=>m.text),['q2','a2']);
});
test('the loading page names the page being opened, in the current language',async()=>{
 const {pageTitle}=await import('../src/services/pageTitles.js');
 assert.equal(pageTitle('/','ar'),'الرئيسية');assert.equal(pageTitle('/courses/','en'),'Courses');
 assert.equal(pageTitle('/learner/certificates','ar'),'شهاداتي');assert.equal(pageTitle('/learner/enrollments/abc/learn','ar'),'الدرس');
 assert.equal(pageTitle('/instructor/courses/new','ar'),'إنشاء دورة');assert.equal(pageTitle('/instructor/courses/x/curriculum','en'),'Course curriculum');
 assert.equal(pageTitle('/admin/users','ar'),'المستخدمون');assert.equal(pageTitle('/category-admin/courses/x/review','ar'),'مراجعة الدورة');
 assert.equal(pageTitle('/no/such/page','ar'),'إسهام');
});
test('assistant overload and limit messages never mention an outside AI service',async()=>{
 const {assistantErrorReason}=await import('../src/services/assistantAccess.js');
 assert.match(assistantErrorReason('assistant-provider','ar').text,/ضغطًا كبيرًا/);
 assert.match(assistantErrorReason('assistant-provider','en').text,/high demand/);
 assert.match(assistantErrorReason('assistant-provider-balance','ar').text,/الحد المسموح/);
 for(const code of ['assistant-provider','assistant-provider-balance','assistant-provider-key','assistant-key-missing','assistant-configuration','assistant-rate-limit'])
  for(const lang of ['ar','en'])assert.doesNotMatch(assistantErrorReason(code,lang).text,/مزوّد|مزود|ذكاء اصطناعي|الذكاء الاصطناعي|provider|Gemini|DeepSeek|AI /i,code+lang);
});
test('a question that only got an error is not kept in saved history',async()=>{
 const {cleanSessions}=await import('../src/services/assistantSessions.js');
 const [kept]=cleanSessions([{id:'s',updated:1,messages:[{id:'1',role:'user',text:'q1'},{id:'2',role:'assistant',kind:'error',text:'',error:'assistant-provider'},{id:'3',role:'user',text:'q2'},{id:'4',role:'assistant',kind:'answer',text:'a2'}]}]);
 assert.deepEqual(kept.messages.map(m=>m.text),['q2','a2']);
});
