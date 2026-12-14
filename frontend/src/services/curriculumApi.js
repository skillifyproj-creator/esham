import { apiBase } from './accountApi.js';

const transientStatus = new Set([502, 503, 504]);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function courseRequest(path, body, method = 'GET', signal) {
  const send = () => fetch(`${apiBase}/api${path}`, {
    method, credentials: 'include', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  let response;
  // Reads are retried once after a brief network or gateway failure; writes are never repeated automatically.
  try { response = await send(); }
  catch (error) { if (method !== 'GET' || signal?.aborted) throw error; await pause(600); response = await send(); }
  if (method === 'GET' && transientStatus.has(response.status) && !signal?.aborted) { await pause(600); response = await send(); }
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(Object.values(data?.errors || {}).flat().join(' ') || data?.title || `Request failed (${response.status})`);
    error.status = response.status;
    error.code = typeof data?.code === 'string' ? data.code : null;
    throw error;
  }
  // A 200 HTML page means the request reached the website, not the API.
  if (/text\/html/i.test(response.headers?.get?.('content-type') || ''))
    throw Object.assign(new Error('The course service returned an invalid response.'), { status: response.status, code: 'response' });
  return data;
}
export const curriculumPath = courseId => `/courses/${courseId}/draft/sections`;
export const courseCoverUrl = (courseId, assetId) => assetId ? `${apiBase}/api/courses/${courseId}/draft/cover/${assetId}/content` : '';
export const loadCurriculumReadiness = (courseId, signal) => courseRequest(`${curriculumPath(courseId)}/readiness`, undefined, 'GET', signal);
export const previewLessonReadiness = (courseId, sectionId, lessonId, lesson, signal) => courseRequest(
  `${curriculumPath(courseId)}/${sectionId}/lessons/readiness`, { lessonId, lesson }, 'POST', signal);
export function mapLesson(x) {
  return { ...x, title: { ar: x.titleAr || '', en: x.titleEn || '' },
    description: { ar: x.descriptionAr || '', en: x.descriptionEn || '' },
    article: { ar: x.articleBodyAr || '', en: x.articleBodyEn || '' },
    minutes: (x.durationSeconds || 0) / 60, duration: (x.durationSeconds || 0) / 60,
    objectives: x.objectives || [], resources: [], video: {}, videoUrl: '' };
}
export function mapSection(x) {
  return { ...x, title: { ar: x.titleAr || '', en: x.titleEn || '' }, lessons: x.lessons.map(mapLesson), task: null };
}
export function mapCourse(x) {
  return { id: x.courseId, image: courseCoverUrl(x.courseId, x.draft?.coverMediaAssetId), instructor: { ar: x.owner?.name || '', en: x.owner?.nameEn || x.owner?.name || '' }, title: { ar: x.draft?.titleAr || '', en: x.draft?.titleEn || '' },
    description: { ar: x.draft?.descriptionAr || '', en: x.draft?.descriptionEn || '' } };
}
