// Loads the content of ONE course for the assistant, server-side, with the caller's own session cookie.
// The backend decides what the caller may read: an enrolled learner gets lesson texts and task
// instructions; anyone else only gets the public syllabus. Browser-supplied course text is never used.
import { identityCookie } from './identity-cookie.mjs';

export const isGuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) && !/^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(value);
const clip = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const pick = (ar, en, language) => language === 'ar' ? clip(ar, 8000) || clip(en, 8000) : clip(en, 8000) || clip(ar, 8000);
const MAX_LESSONS = 40, LESSON_TEXT = 4000, TOTAL_TEXT = 90000;

export function backendBase(sessionUrl) {
  const url = new URL(sessionUrl);
  url.pathname = url.pathname.replace(/\/auth\/session\/?$/i, ''); url.search = ''; url.hash = '';
  return url.href.replace(/\/$/, '');
}

async function getJson(fetcher, url, cookie, signal) {
  const response = await fetcher(url, { headers: { Accept: 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, redirect: 'error', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000) });
  if (!response.ok) return null;
  try { return await response.json(); } catch { return null; }
}
async function mapLimit(items, limit, work) {
  const results = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (next < items.length) { const index = next++; results[index] = await work(items[index]); } }));
  return results;
}

// Builds a bounded, plain-data course record. Returns null when nothing could be read.
export function createCourseLoader(sessionUrl, { fetcher = fetch, now = Date.now, ttl = 120000 } = {}) {
  const base = backendBase(sessionUrl), cache = new Map();
  async function load({ cookie, accountId, courseId, enrollmentId, language = 'ar', signal }) {
    const selected = identityCookie(cookie);
    let access = 'public', learning = null, lessonTexts = new Map(), tasks = [];
    if (isGuid(enrollmentId) && selected) {
      learning = await getJson(fetcher, `${base}/me/enrollments/${enrollmentId}/learning`, selected, signal);
      // The enrollment must belong to the verified caller.
      if (learning && learning.accountId === accountId && isGuid(learning.courseId)) {
        access = 'enrolled'; courseId = learning.courseId;
        const lessons = (learning.sections || []).flatMap(s => s.lessons || []).filter(l => isGuid(l.id)).slice(0, MAX_LESSONS);
        let budget = TOTAL_TEXT;
        const details = await mapLimit(lessons, 6, lesson => getJson(fetcher, `${base}/me/enrollments/${enrollmentId}/learning/lessons/${lesson.id}`, selected, signal).catch(() => null));
        details.forEach((detail, index) => {
          const text = clip(pick(detail?.descriptionAr, detail?.descriptionEn, language), Math.min(LESSON_TEXT, Math.max(0, budget)));
          budget -= text.length; if (text) lessonTexts.set(lessons[index].id, text);
        });
        const taskPage = await getJson(fetcher, `${base}/me/enrollments/${enrollmentId}/tasks`, selected, signal).catch(() => null);
        if (taskPage?.accountId === accountId && Array.isArray(taskPage.items)) tasks = taskPage.items.slice(0, 10).map(t => ({
          title: pick(t.titleAr, t.titleEn, language).slice(0, 300),
          description: pick(t.descriptionAr, t.descriptionEn, language).slice(0, 3000),
          instructions: pick(t.instructions?.ar, t.instructions?.en, language).slice(0, 3000),
          requirements: (t.requirements || []).slice(0, 20).map(r => pick(r?.ar, r?.en, language).slice(0, 300)).filter(Boolean),
        }));
      } else learning = null;
    }
    if (!isGuid(courseId)) return null;
    const published = await getJson(fetcher, `${base}/api/courses/public/${courseId}`, null, signal).catch(() => null);
    if (!learning && !published) return null;
    const sections = learning
      ? learning.sections.map(s => ({ title: pick(s.titleAr, s.titleEn, language).slice(0, 300), lessons: (s.lessons || []).map(l => ({ title: pick(l.titleAr, l.titleEn, language).slice(0, 300), type: clip(l.contentType, 20), text: lessonTexts.get(l.id) || '' })) }))
      : (published.sections || []).map(s => ({ title: pick(s.titleAr, s.titleEn, language).slice(0, 300), lessons: (s.lessons || []).map(l => ({ title: pick(l.titleAr, l.titleEn, language).slice(0, 300), type: clip(l.contentType, 20), text: '' })) }));
    return {
      id: courseId.toLowerCase(), access,
      title: pick(learning?.titleAr ?? published?.titleAr, learning?.titleEn ?? published?.titleEn, language).slice(0, 300),
      description: pick(published?.descriptionAr, published?.descriptionEn, language).slice(0, 4000),
      instructor: clip(published?.instructor?.name || published?.instructor?.nameEn, 120),
      level: clip(published?.level, 30),
      objectives: (published?.objectives || []).slice(0, 20).map(o => typeof o === 'string' ? clip(o, 400) : pick(o?.ar ?? o?.textAr, o?.en ?? o?.textEn, language).slice(0, 400)).filter(Boolean),
      sections: sections.slice(0, 30), tasks,
    };
  }
  return async options => {
    const key = `${options.accountId}|${options.enrollmentId || ''}|${options.courseId || ''}|${options.language}`;
    const hit = cache.get(key);
    if (hit && hit.until > now()) return hit.value;
    const value = await load(options);
    if (cache.size > 500) cache.clear();
    if (value) cache.set(key, { value, until: now() + ttl });
    return value;
  };
}
