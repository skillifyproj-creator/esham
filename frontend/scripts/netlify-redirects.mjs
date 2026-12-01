// Writes dist/_redirects after `vite build`. When ESHAM_BACKEND_ORIGIN / ESHAM_AI_ORIGIN are set
// (Netlify site environment variables), the website proxies:
//   /backend/*  -> ESHAM_BACKEND_ORIGIN/*   (ASP.NET API on MonsterASP)
//   /ai/*       -> ESHAM_AI_ORIGIN/*        (AI gateway on Render)
// so the browser only ever talks to one HTTPS origin and the session cookie stays first-party.
// Without them only the single-page-app fallback is written (same as before).
import { writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));

// allowHttp: the backend host may be plain http (e.g. a free MonsterASP site without a certificate).
// Visitors still use the website over https; only the Netlify -> API hop is unencrypted.
export function origin(name, value, { allowHttp = false } = {}) {
  if (!value) return null;
  const url = new URL(value);
  const scheme = url.protocol === 'https:' || (allowHttp && url.protocol === 'http:');
  if (!scheme || url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== ''))
    throw new Error(`${name} must be an ${allowHttp ? 'http(s)' : 'https'} origin such as https://example.com`);
  return url.origin;
}

export function redirects(env) {
  const backend = origin('ESHAM_BACKEND_ORIGIN', env.ESHAM_BACKEND_ORIGIN, { allowHttp: true });
  const ai = origin('ESHAM_AI_ORIGIN', env.ESHAM_AI_ORIGIN);
  return [
    backend && `/backend/*  ${backend}/:splat  200!`,
    ai && `/ai/*  ${ai}/:splat  200!`,
    '/*  /index.html  200',
  ].filter(Boolean).join('\n') + '\n';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1] && existsSync(dist)) {
  const content = redirects(process.env);
  writeFileSync(new URL('_redirects', `file://${dist.replace(/\\/g, '/')}`), content);
  console.log(`Wrote dist/_redirects (${content.trim().split('\n').length} rules).`);
}
