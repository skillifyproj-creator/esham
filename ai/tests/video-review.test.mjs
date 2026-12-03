import test from 'node:test';
import assert from 'node:assert/strict';
import { createReviewServer, MAX_BYTES } from '../src/server.mjs';
import { normalizeReview, reviewVideo } from '../src/gemini.mjs';
import { matchingScreening, courseHasFlaggedVideo } from '../../frontend/src/services/videoSafetyPolicy.js';

const metadata = { mediaId: 'original', duration: 4, mimeType: 'video/webm', model: 'test-model' };
const clean = { complete: true, verdict: 'no-flags', findings: [] };
const finding = { time: 2, category: 'fire-risk', reasonAr: 'يد قريبة من النار', reasonEn: 'Hand close to fire' };
const google = value => async () => new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(value) }] } }] }));

test('incomplete, inconsistent and uncertain results never approve media', () => {
  for (const input of [{ ...clean, complete: false }, { ...clean, verdict: 'review' }, { ...clean, findings: [finding] }]) assert.equal(normalizeReview(input, metadata).status, 'review');
  for (const input of [null, [], 'text']) assert.throws(() => normalizeReview(input, metadata));
  // Malformed model output is kept as findings that need human review; it never becomes a clean result.
  for (const input of [{}, { ...clean, findings: [{ ...finding, time: -1 }] }, { ...clean, findings: [{ ...finding, time: 5 }] }, { ...clean, findings: [{ ...finding, category: 'invented' }] }, { ...clean, findings: [{ ...finding, reasonEn: '' }] }, { ...clean, findings: [{ ...finding, time: 'soon' }] }]) {
    const result = normalizeReview(input, metadata);
    assert.equal(result.status, 'review');
    assert.ok(result.findings.length > 0 && result.findings.every(f => f.time >= 0 && f.time <= metadata.duration && f.reasonAr && f.reasonEn));
  }
  assert.equal(normalizeReview({ ...clean, verdict: 'review', findings: [{ ...finding, time: '0:03' }] }, metadata).findings[0].time, 3);
  assert.equal(normalizeReview({ ...clean, verdict: 'review', findings: [{ ...finding, time: 9 }] }, metadata).findings[0].time, 4);
});
test('cloud results bind to media and duration, and block local course approval on review', () => {
  const video = { mediaId: 'original', durationSeconds: 4, screening: normalizeReview({ ...clean, findings: [finding] }, metadata) };
  assert.equal(matchingScreening(video).status, 'review');
  assert.equal(matchingScreening({ ...video, mediaId: 'edited' }), null);
  assert.equal(matchingScreening({ ...video, durationSeconds: 3 }), null);
  assert.equal(matchingScreening({ ...video, screening: { ...video.screening, status: 'no-flags' } }), null);
  assert.equal(courseHasFlaggedVideo({ curriculum: [{ lessons: [{ video }] }] }), true);
});
test('Google adapter sends binary video and schema without placing key in URL', async () => {
  const bytes = Buffer.from('test');
  const response = await reviewVideo(bytes, metadata, { apiKey: 'test-secret', model: 'test-model', fetcher: async (url, options) => {
    assert.ok(!url.includes('test-secret'));
    assert.equal(options.headers['x-goog-api-key'], 'test-secret');
    const body = JSON.parse(options.body);
    assert.equal(body.contents[0].parts[0].inlineData.data, bytes.toString('base64'));
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    return google(clean)();
  } });
  assert.equal(response.status, 'no-flags');
});
test('Google block becomes human review; truncation, invalid JSON and quota fail closed', async () => {
  const options = fetcher => ({ apiKey: 'test', model: 'test', fetcher });
  assert.equal((await reviewVideo(Buffer.alloc(0), metadata, options(async () => new Response(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } }))))).status, 'review');
  // Truncated or unparseable answers become "needs human review" instead of a failed scan.
  for (const data of [{ candidates: [{ finishReason: 'MAX_TOKENS' }] }, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'bad' }] } }] }, { candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: JSON.stringify(clean) }] } }] }])
    assert.equal((await reviewVideo(Buffer.alloc(0), metadata, options(async () => new Response(JSON.stringify(data))))).status, 'review');
  const fenced = { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '```json\n' + JSON.stringify(clean) + '\n```' }] } }] };
  assert.equal((await reviewVideo(Buffer.alloc(0), metadata, options(async () => new Response(JSON.stringify(fenced))))).status, 'no-flags');
  await assert.rejects(reviewVideo(Buffer.alloc(0), metadata, options(async () => new Response('', { status: 403 }))), /key-invalid/);
  await assert.rejects(reviewVideo(Buffer.alloc(0), metadata, options(async () => new Response('', { status: 429 }))), /rate-limit/);
  await assert.rejects(reviewVideo(Buffer.alloc(0), metadata, { apiKey: '' }), /key-missing/);
});
test('unknown model falls back to the next model; transient provider errors are retried once', async () => {
  const used = [];
  const result = await reviewVideo(Buffer.alloc(0), metadata, { apiKey: 'k', model: 'retired', fallbackModels: ['current'], retryDelay: 0, fetcher: async url => {
    used.push(decodeURIComponent(url.split('/models/')[1].split(':')[0]));
    return used.length === 1 ? new Response('{}', { status: 404 }) : used.length === 2 ? new Response('{}', { status: 503 }) : google(clean)();
  } });
  assert.equal(result.status, 'no-flags'); assert.equal(result.model, 'current');
  assert.deepEqual(used, ['retired', 'current', 'current']);
  await assert.rejects(reviewVideo(Buffer.alloc(0), metadata, { apiKey: 'k', model: 'retired', fallbackModels: [], fetcher: async () => new Response('{}', { status: 404 }) }), /screening-model/);
});
test('review server detects the real container when the declared type is wrong', async () => {
  let seen;
  await withServer({ apiKey: 'test', review: async (_, m) => { seen = m.mimeType; return normalizeReview(clean, { ...m, model: 'test' }); } }, async base => {
    const mp4 = Buffer.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    assert.equal((await fetch(`${base}/video/review`, { method: 'POST', headers, body: mp4 })).status, 200);
    assert.equal(seen, 'video/mp4');
  });
});

async function withServer(config, work) {
  const server = createReviewServer(config);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await work(`http://127.0.0.1:${server.address().port}`); }
  finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
}
const headers = { Origin: 'http://127.0.0.1:5174', 'Content-Type': 'video/webm', 'X-Media-Id': 'original', 'X-Video-Duration': '4', 'X-Review-Consent': 'google-video-upload' };
const bytes = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0]);
test('HTTP endpoint rejects untrusted origins, missing consent and missing key without invoking Google', async () => {
  let called = 0;
  await withServer({ apiKey: '', review: () => called++ }, async base => {
    assert.equal((await fetch(`${base}/video/review`, { method: 'POST', headers, body: bytes })).status, 503);
    assert.equal((await fetch(`${base}/video/review`, { method: 'POST', headers: { ...headers, Origin: 'https://evil.example' }, body: bytes })).status, 403);
    assert.equal((await fetch(`${base}/video/review`, { method: 'POST', headers: { ...headers, 'X-Review-Consent': '' }, body: bytes })).status, 400);
    assert.equal(called, 0);
  });
});
test('HTTP bridge handles valid video, invalid signature, preflight, oversize and review failures', async () => {
  await withServer({ apiKey: 'test', review: async (_, m) => normalizeReview(clean, { ...m, model: 'test' }) }, async base => {
    assert.equal((await fetch(`${base}/video/review`, { method: 'OPTIONS', headers: { Origin: headers.Origin } })).status, 204);
    assert.equal((await fetch(`${base}/video/review`, { method: 'POST', headers, body: Buffer.from('wrong') })).status, 400);
    const result = await fetch(`${base}/video/review`, { method: 'POST', headers, body: bytes });
    assert.equal(result.status, 200); assert.equal((await result.json()).status, 'no-flags');
    assert.equal((await fetch(`${base}/video/review`, { method: 'POST', headers, body: Buffer.alloc(MAX_BYTES + 1) })).status, 413);
  });
  await withServer({ apiKey: 'test', review: async () => { throw new Error('upstream secret detail'); } }, async base => {
    const result = await fetch(`${base}/video/review`, { method: 'POST', headers, body: bytes });
    assert.equal(result.status, 502); assert.equal((await result.json()).error, 'screening-service');
  });
});

test('busy or rate-limited video models fall back to the lighter model', async () => {
  const {reviewVideo,reviewModels}=await import('../src/gemini.mjs');
  assert.deepEqual(reviewModels('gemini-3.8-flash',undefined).slice(-1),['gemini-3.5-flash-lite']);
  const seen=[];
  const ok={candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({complete:true,verdict:'no-flags',findings:[]})}]}}]};
  const fetcher=async url=>{const name=url.split('/models/')[1].split(':')[0];seen.push(name);
    return name==='lite'?new Response(JSON.stringify(ok),{status:200}):new Response('{}',{status:name==='limited'?429:503});};
  const result=await reviewVideo(Buffer.from('x'),{mimeType:'video/webm',duration:2,mediaId:'m'},{apiKey:'k',model:'busy',fallbackModels:['limited','lite'],fetcher,retryDelay:0});
  assert.equal(result.status,'no-flags');assert.equal(result.model,'lite');
  assert.deepEqual(seen,['busy','busy','limited','lite']);
  await assert.rejects(reviewVideo(Buffer.from('x'),{mimeType:'video/webm',duration:2,mediaId:'m'},{apiKey:'k',model:'limited',fallbackModels:[],fetcher,retryDelay:0}),/screening-rate-limit/);
});

test('written or spoken insults are flagged even when the model calls the video clean', async () => {
  const { offensiveWords } = await import('../src/gemini.mjs');
  assert.deepEqual(offensiveWords(['يا حمار، أنت غبي']).sort(), ['غبي', 'يا حمار'].sort());
  assert.deepEqual(offensiveWords(['STUPID IDIOT']), ['stupid', 'idiot']);
  assert.deepEqual(offensiveWords(['الكلب حيوان أليف والحمار يحمل الأثقال', 'دالة SUM تجمع الأرقام']), []);
  const missed = { visibleText: ['الدرس الأول', 'أنت غبي'], speech: '', complete: true, verdict: 'no-flags', findings: [] };
  const result = await reviewVideo(Buffer.from('test'), metadata, { apiKey: 'test', model: 'test', fetcher: async (url, options) => {
    const body = JSON.parse(options.body);
    assert.deepEqual(body.generationConfig.responseSchema.propertyOrdering.slice(0, 2), ['visibleText', 'speech']);
    assert.match(body.systemInstruction.parts[0].text, /offensive-language/);
    return google(missed)();
  } });
  assert.equal(result.status, 'review');
  assert.equal(result.findings[0].category, 'offensive-language');
  assert.equal(result.version, 'gemini-review-v2');
  assert.equal('visibleText' in result, false);
  const video = { mediaId: metadata.mediaId, durationSeconds: metadata.duration, screening: result };
  assert.equal(matchingScreening(video).status, 'review');
});
