import { aiEndpoint } from './aiEndpoint.js';
import { validCloudReview } from './cloudReviewPolicy.js';

// Public address only. API keys belong to the independent service, never VITE_* variables.
export const cloudReviewUrl = aiEndpoint(import.meta.env?.VITE_VIDEO_REVIEW_API_URL, import.meta.env?.DEV, 8000);

const MAX_BYTES = 20 * 1024 * 1024;
const TOTAL_TIMEOUT = 180000;

// The recorded/uploaded label is not always reliable (e.g. Safari): fall back to the file name, then the bytes.
export async function videoMimeType(blob, name = '') {
  const declared = (blob?.type || '').split(';')[0].trim().toLowerCase();
  if (['video/mp4', 'video/webm'].includes(declared)) return declared;
  try {
    const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
    if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return 'video/webm';
    if (String.fromCharCode(...head.slice(4, 8)) === 'ftyp') return 'video/mp4';
  } catch { /* fall back to the name */ }
  if (/\.mp4$/i.test(name)) return 'video/mp4';
  if (/\.webm$/i.test(name)) return 'video/webm';
  return declared;
}

// Proxies and sleeping hosts answer with HTML or empty bodies; map those to stable error codes.
async function readJson(response) {
  const text = await response.text().catch(() => '');
  try { return text ? JSON.parse(text) : null; } catch { return null; }
}
function errorFor(response, body) {
  if (/^screening-[a-z-]+$/.test(body?.error)) return body.error;
  if (response.status === 401) return 'screening-unauthorized';
  if (response.status === 403) return 'screening-forbidden';
  if (response.status === 413) return 'screening-cloud-size';
  if (response.status === 429) return 'screening-rate-limit';
  if (response.status === 504) return 'screening-timeout';
  if ([502, 503].includes(response.status)) return 'screening-unavailable';
  return 'screening-service';
}
const wait = (ms, signal) => new Promise((resolve, reject) => {
  const timer = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
});

// A free-tier AI host may be asleep; give it a few chances to wake before reporting it unavailable.
async function checkHealth(signal, onProgress) {
  for (let attempt = 0; ; attempt++) {
    let response = null;
    try { response = await fetch(`${cloudReviewUrl}/health`, { signal, credentials: 'include', cache: 'no-store' }); }
    catch (error) { if (signal.aborted) throw error; }
    if (response?.ok) {
      const body = await readJson(response);
      if (!body?.configured) throw new Error('screening-key-missing');
      return;
    }
    if (attempt >= 3) throw new Error('screening-cloud-unavailable');
    onProgress({ phase: 'waking', percent: 0 });
    await wait(4000, signal);
  }
}

export async function screenVideoWithGemini(blob, metadata, { signal, onProgress = () => {}, consent = false } = {}) {
  if (!consent) throw new Error('screening-consent');
  if (!cloudReviewUrl) throw new Error('screening-cloud-unavailable');
  if (!(blob instanceof Blob) || !blob.size || blob.size > MAX_BYTES) throw new Error('screening-cloud-size');
  const mimeType = await videoMimeType(blob, metadata?.name);
  if (!['video/mp4', 'video/webm'].includes(mimeType) || !metadata.mediaId || !Number.isFinite(metadata.durationSeconds) || metadata.durationSeconds <= 0 || metadata.durationSeconds > 600) throw new Error('screening-cloud-format');
  const controller = new AbortController();
  const cancel = () => controller.abort(signal.reason);
  signal?.addEventListener('abort', cancel, { once: true });
  const timeout = setTimeout(() => controller.abort(new Error('screening-timeout')), TOTAL_TIMEOUT);
  try {
    if (signal?.aborted) cancel();
    await checkHealth(controller.signal, onProgress);
    onProgress({ phase: 'cloud', percent: 0 });
    const response = await fetch(`${cloudReviewUrl}/video/review`, {
      method: 'POST', signal: controller.signal, credentials: 'include', body: blob,
      headers: { 'Content-Type': mimeType, 'X-Media-Id': encodeURIComponent(metadata.mediaId), 'X-Video-Duration': String(metadata.durationSeconds), 'X-Review-Consent': 'google-video-upload', 'X-Review-Mode': 'async' },
    });
    let body = await readJson(response), status = response;
    if (response.status === 202 && typeof body?.jobId === 'string') {
      // Poll until the gateway finishes the review; each poll is a short request.
      for (let poll = 0; ; poll++) {
        await wait(poll === 0 ? 4000 : 3000, controller.signal);
        onProgress({ phase: 'cloud', percent: Math.min(90, 10 + poll * 6) });
        const update = await fetch(`${cloudReviewUrl}/video/review/status`, {
          method: 'POST', signal: controller.signal, credentials: 'include', cache: 'no-store',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jobId: body.jobId }),
        });
        const next = await readJson(update);
        if (update.ok && next?.state === 'pending') continue;
        // Brief proxy hiccups while polling are retried; the job keeps running on the server.
        if ([502, 503, 504].includes(update.status) && !next?.error && poll < 50) continue;
        body = next; status = update; break;
      }
    }
    if (!status.ok) throw new Error(errorFor(status, body));
    if (!validCloudReview(body, metadata.mediaId, metadata.durationSeconds)) throw new Error('screening-result');
    onProgress({ phase: 'cloud', percent: 100 });
    return body;
  } catch (error) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    if (controller.signal.aborted) throw new Error('screening-timeout');
    if (error instanceof TypeError) throw new Error('screening-cloud-unavailable');
    throw error;
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort', cancel); }
}
