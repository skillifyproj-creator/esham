import test from 'node:test';
import assert from 'node:assert/strict';
import { redirects } from '../scripts/netlify-redirects.mjs';

test('netlify proxies backend and AI before the SPA fallback', () => {
  const rules = redirects({ ESHAM_BACKEND_ORIGIN: 'https://esham-api.runasp.net/', ESHAM_AI_ORIGIN: 'https://esham-ai.onrender.com' }).trim().split('\n');
  assert.deepEqual(rules, [
    '/backend/*  https://esham-api.runasp.net/:splat  200!',
    '/ai/*  https://esham-ai.onrender.com/:splat  200!',
    '/*  /index.html  200',
  ]);
  assert.equal(redirects({}).trim(), '/*  /index.html  200');
});

test('backend may be plain http (free hosting without a certificate); AI must stay https', () => {
  assert.equal(redirects({ ESHAM_BACKEND_ORIGIN: 'http://esham-api.runasp.net' }).split('\n')[0], '/backend/*  http://esham-api.runasp.net/:splat  200!');
  assert.throws(() => redirects({ ESHAM_AI_ORIGIN: 'http://esham-ai.onrender.com' }), /https origin/);
  for (const bad of ['ftp://x.com', 'https://user:pw@x.com', 'https://x.com/path', 'https://x.com/?q=1'])
    assert.throws(() => redirects({ ESHAM_BACKEND_ORIGIN: bad }), /origin/);
});
