// Loads the signed-in user's OWN account summary for the assistant, server-side, with the caller's session cookie.
// Only the identity cookie is forwarded, every response must belong to the verified caller, and only a small,
// plain-data summary (no emails, verification codes or internal IDs) is handed to the model.
import { identityCookie } from './identity-cookie.mjs';
import { backendBase, isGuid } from './course-context.mjs';

const text = (value, limit = 300) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const pick = (ar, en, language) => language === 'ar' ? text(ar) || text(en) : text(en) || text(ar);
const int = value => Number.isSafeInteger(value) ? value : null;
const day = value => { const time = Date.parse(value); return Number.isFinite(time) ? new Date(time).toISOString().slice(0, 10) : null; };

async function getJson(fetcher, url, cookie, signal) {
  try {
    const timeout = AbortSignal.timeout(6000);
    const response = await fetcher(url, { headers: { Accept: 'application/json', Cookie: cookie }, redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    if (!response.ok) return null;
    return await response.json();
  } catch (error) { if (signal?.aborted) throw error; return null; }
}
const own = (data, accountId) => data && typeof data === 'object' && data.accountId === accountId ? data : null;
const items = (data, accountId, limit) => Array.isArray(own(data, accountId)?.items) ? data.items.slice(0, limit) : null;

export function createAccountLoader(sessionUrl, { fetcher = fetch, now = Date.now, ttl = 15000 } = {}) {
  const base = backendBase(sessionUrl), cache = new Map();
  async function load({ cookie, accountId, roles = [], language = 'ar', signal }) {
    const selected = identityCookie(cookie);
    if (!selected || !isGuid(accountId)) return null;
    const get = path => getJson(fetcher, `${base}${path}`, selected, signal);
    const teaches = roles.some(role => /instructor/i.test(role));
    const [wallet, transactions, enrollments, certificates, unread, notifications, availability, teaching, mine] = await Promise.all([
      get('/me/wallet'), get('/me/wallet/transactions?page=1&pageSize=8'), get('/me/enrollments?page=1&pageSize=20'),
      get('/me/certificates?page=1&pageSize=20'), get('/me/notifications/unread-count'), get('/me/notifications?page=1&pageSize=5'),
      get('/me/enrollments/purchase-availability'),
      teaches ? get('/me/wallet/teaching-summary?page=1&pageSize=20') : null, teaches ? get('/api/courses/mine') : null,
    ]);
    const enrollmentRows = items(enrollments, accountId, 20) || [];
    // Progress per course (bounded): the version state is the same figure the learner sees on the course page.
    const progress = await Promise.all(enrollmentRows.slice(0, 10).map(e => isGuid(e.id) ? get(`/me/enrollments/${e.id}/version-state`) : null));
    const ownWallet = own(wallet, accountId);
    const summary = {
      asOf: new Date(now()).toISOString(),
      roles: roles.filter(r => typeof r === 'string').slice(0, 5),
      wallet: ownWallet && Number.isSafeInteger(ownWallet.balance) ? { balance: ownWallet.balance, earnedTotal: int(ownWallet.earned), spentTotal: int(ownWallet.spent) } : null,
      enrollmentCostPoints: own(availability, accountId) ? int(availability.cost) : null,
      recentTransactions: items(transactions, accountId, 8)?.map(t => ({ amount: int(t.amount), type: text(t.transactionType, 40), course: pick(t.courseTitleAr, t.courseTitleEn, language) || null, date: day(t.createdAt) })) ?? null,
      enrollments: enrollments && own(enrollments, accountId) ? {
        total: int(enrollments.totalCount) ?? enrollmentRows.length,
        items: enrollmentRows.map((e, index) => {
          const state = progress[index] && progress[index].enrollmentId === e.id ? progress[index] : null;
          return { course: pick(e.titleAr, e.titleEn, language), instructor: text(language === 'ar' ? e.instructorName || e.instructorNameEn : e.instructorNameEn || e.instructorName, 120), status: text(e.status, 30), enrolledAt: day(e.enrolledAt), completedAt: day(e.completedAt), lastOpenedAt: day(e.lastOpenedAt), progressPercent: state ? int(Math.round(state.progressPercentage)) : null, hasCertificate: state ? isGuid(state.certificateId) : null };
        }),
      } : null,
      certificates: items(certificates, accountId, 20)?.map(c => ({ course: pick(c.courseTitleSnapshotAr, c.courseTitleSnapshotEn, language), instructor: text(c.instructorNameSnapshot, 120), status: text(c.status, 20), issuedAt: day(c.issuedAt) })) ?? null,
      notifications: own(unread, accountId) ? { unread: int(unread.unreadCount), recent: (items(notifications, accountId, 5) || []).map(n => ({ title: pick(n.titleAr, n.titleEn, language), message: pick(n.messageAr, n.messageEn, language), date: day(n.createdAt), read: n.isRead === true })) } : null,
      teaching: teaches ? {
        pointsEarnedFromTeaching: own(teaching, accountId) ? int(teaching.totalEarned) : null,
        courses: Array.isArray(mine) ? mine.slice(0, 20).map(c => ({ title: pick(c.titleAr, c.titleEn, language) || (language === 'ar' ? 'مسودة بلا عنوان' : 'Untitled draft'), reviewStatus: text(c.reviewStatus, 30) || 'draft', published: isGuid(c.publishedVersionId), category: pick(c.categoryNameAr, c.categoryNameEn, language) || null })) : null,
      } : null,
    };
    // Nothing readable: let the assistant say so instead of guessing.
    return summary.wallet || summary.enrollments || summary.certificates || summary.notifications ? summary : null;
  }
  return async options => {
    const key = `${options.accountId}|${options.language}`;
    const hit = cache.get(key);
    if (hit && hit.until > now()) return hit.value;
    const value = await load(options);
    if (cache.size > 2000) cache.clear();
    if (value) cache.set(key, { value, until: now() + ttl });
    return value;
  };
}
