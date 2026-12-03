import test from 'node:test';
import assert from 'node:assert/strict';
import { chatAnswer, isFollowUp, lastExchange } from '../src/chat.mjs';

test('short "I did not understand" replies are follow-ups; real questions are not', () => {
  for (const t of ['ما فهمت', 'مش واضح', 'وضح أكثر', 'كيف يعني؟', 'ليش', 'I don\'t understand', 'explain more']) assert.equal(isFollowUp(t), true, t);
  for (const t of ['كيف أسجل في دورة؟', 'كم رصيد نقاطي الحالي؟', 'شو الشهادات', 'how do I enroll in a course', 'explain the points system']) assert.equal(isFollowUp(t), false, t);
});

test('a follow-up is anchored to the last exchange, not earlier topics', async () => {
  const history = [
    { role: 'user', text: 'كم رصيد نقاطي؟' }, { role: 'assistant', text: 'رصيدك 40 نقطة.' },
    { role: 'user', text: 'كيف أسجل في دورة؟' }, { role: 'assistant', text: 'افتح استكشف الدورات ثم اضغط التسجيل.' },
  ];
  assert.deepEqual(lastExchange(history), { userQuestion: 'كيف أسجل في دورة؟', assistantAnswer: 'افتح استكشف الدورات ثم اضغط التسجيل.' });
  let sent, query;
  const fetcher = async (_url, options) => { sent = JSON.parse(options.body); return { ok: true, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ inScope: true, answer: 'شرح أبسط', sourceIds: [], answerType: 'general' }) }] } }] }) }; };
  await chatAnswer({ message: 'ما فهمت', history, catalog: [] }, { apiKey: 'test-secret', model: 'gemini-test', fetcher, retriever: async q => { query = q; return []; } });
  const input = JSON.parse(sent.contents[0].parts.at(-1).text);
  assert.equal(input.followUpOf.userQuestion, 'كيف أسجل في دورة؟');
  assert.match(query, /كيف أسجل في دورة/);
  assert.doesNotMatch(query, /نقاط/);
  assert.match(sent.systemInstruction.parts[0].text, /followUpOf/);
});

test('a new question carries no follow-up anchor', async () => {
  let sent;
  const fetcher = async (_url, options) => { sent = JSON.parse(options.body); return { ok: true, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ inScope: true, answer: 'x', sourceIds: [], answerType: 'general' }) }] } }] }) }; };
  await chatAnswer({ message: 'كيف أحصل على شهادة؟', history: [{ role: 'user', text: 'a' }, { role: 'assistant', text: 'b' }], catalog: [] }, { apiKey: 'test-secret', model: 'gemini-test', fetcher, retriever: async () => [] });
  assert.equal(JSON.parse(sent.contents[0].parts.at(-1).text).followUpOf, undefined);
});
