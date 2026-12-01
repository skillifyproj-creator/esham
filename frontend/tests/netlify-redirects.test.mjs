import test from 'node:test';
import assert from 'node:assert/strict';
import { redirects } from '../scripts/netlify-redirects.mjs';

test('netlify proxies backend and AI before the SPA fallback, only to https origins', () => {
  const rules = redirects({ ESHAM_BACKEND_ORIGIN: 'https://esham-api.runasp.net/', ESHAM_AI_ORIGIN: 'https://esham-ai.onrender.com' }).trim().split('\n');
  assert.deepEqual(rules, [
    '/backend/*  https://esham-api.runasp.net/:splat  200!',
    '/ai/*  https://esham-ai.onrender.com/:splat  200!',
    '/*  /index.html  200',
  ]);
  assert.equal(redirects({}).trim(), '/*  /index.html  200');
  for (const bad of ['http://esham-api.runasp.net', 'https://user:pw@x.com', 'https://x.com/path', 'https://x.com/?q=1'])
    assert.throws(() => redirects({ ESHAM_BACKEND_ORIGIN: bad }), /https origin/);
});
