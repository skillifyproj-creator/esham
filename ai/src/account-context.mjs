// Loads the signed-in caller's OWN account summary for the assistant, server-side, with the caller's
// session cookie only. Every response that names an account must match the verified caller; anything
// else is dropped. The browser never supplies account data, and the assistant can only read it.
import { identityCookie } from './identity-cookie.mjs';
import { backendBase } from './course-context.mjs';

const clip = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const title = (ar, en, language) => (language === 'ar' ? clip(ar, 200) || clip(en, 200) : clip(en, 200) || clip(ar, 200));
const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
const num = value => Number.isFinite(value) ? value : null;

async function getJson(fetcher, url, cookie, signal) {
  try {
    const response = await fetcher(url, { headers: { Accept: 'application/json', Cookie: cookie }, redirect: 'error', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    return await response.json();
  } catch { return null; }
}

// Returns a bounded plain-data summary, or null when nothing could be read.
export function createAccountLoader(sessionUrl, { fetcher = fetch, now = Date.now, ttl = 15000 } = {}) {
  const base = backendBase(sessionUrl), cache = new Map();
  async function load({ cookie, accountId, role, language = 'ar', signal }) {
    const selected = identityCookie(cookie);
    if (!selected || !accountId) return null;
    const own = value => value && value.accountId === accountId ? value : null;
    const teaching = role === 'instructor' || role === 'both';
    const get = path => getJson(fetcher, base + path, selected, signal);
    const [wallet, transactions, enrollments, certificates, unread, courses, earnings, dashboard] = await Promise.all([
      get('/me/wallet').then(own),
      get('/me/wallet/transactions?page=1&pageSize=5').then(own),
      get('/me/enrollments?page=1&pageSize=20').then(own),
      get('/me/certificates?page=1&pageSize=20').then(own),
      get('/me/notifications/unread-count').then(own),
      teaching ? get('/api/courses/mine') : null,
      teaching ? get('/me/wallet/teaching-summary').then(own) : null,
      teaching ? get('/api/instructor/dashboard').then(own) : null,
    ]);
    const summary = {
      accountType: role,
      ...(wallet ? { points: { balance: num(wallet.balance), totalEarned: num(wallet.earned), totalSpent: num(wallet.spent) } } : {}),
      ...(transactions && Array.isArray(transactions.items) ? { recentPointTransactions: transactions.items.slice(0, 5).map(t => ({
        amount: num(t.amount), type: clip(t.transactionType, 40), course: title(t.courseTitleAr, t.courseTitleEn, language), date: day(t.createdAt) })) } : {}),
      ...(enrollments && Array.isArray(enrollments.items) ? { enrolledCourses: { total: num(enrollments.totalCount), items: enrollments.items.slice(0, 20).map(e => ({
        title: title(e.titleAr, e.titleEn, language), status: clip(e.status, 30), instructor: clip(language === 'ar' ? e.instructorName || e.instructorNameEn : e.instructorNameEn || e.instructorName, 120),
        enrolledOn: day(e.enrolledAt), completedOn: day(e.completedAt) })) } } : {}),
      ...(certificates && Array.isArray(certificates.items) ? { certificates: { total: num(certificates.total), items: certificates.items.slice(0, 20).map(c => ({
        course: title(c.courseTitleSnapshotAr, c.courseTitleSnapshotEn, language), status: clip(c.status, 30), issuedOn: day(c.issuedAt) })) } } : {}),
      ...(unread ? { unreadNotifications: num(unread.unreadCount) } : {}),
      ...(Array.isArray(courses) ? { teachingCourses: courses.slice(0, 20).map(c => ({
        title: title(c.titleAr, c.titleEn, language), reviewStatus: clip(c.reviewStatus, 40), published: Boolean(c.publishedVersionId),
        enrollmentPaused: Boolean(c.enrollmentPaused), category: title(c.categoryNameAr, c.categoryNameEn, language) })) } : {}),
      ...(earnings ? { teachingPointsEarned: num(earnings.totalEarned) } : {}),
      ...(dashboard?.learners ? { teachingStats: { learnersEnrolled: num(dashboard.learners.enrolled), learnersCompleted: num(dashboard.learners.completed),
        learnersInProgress: num(dashboard.learners.inProgress), averageRating: num(dashboard.ratings?.average), ratingsCount: num(dashboard.ratings?.total) } } : {}),
    };
    return Object.keys(summary).length > 1 ? summary : null;
  }
  return async options => {
    const key = `${options.accountId}|${options.role}|${options.language}`;
    const hit = cache.get(key);
    if (hit && hit.until > now()) return hit.value;
    const value = await load(options);
    if (cache.size > 2000) cache.clear();
    if (value) cache.set(key, { value, until: now() + ttl });
    return value;
  };
}
