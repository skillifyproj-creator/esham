import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccountLoader } from '../src/account-context.mjs';

const me = 'aaaaaaaa-0000-4000-8000-000000000001';
const enrollmentId = 'bbbbbbbb-0000-4000-8000-000000000002';
const routes = {
  '/me/wallet': { accountId: me, balance: 40, earned: 60, spent: 20 },
  '/me/wallet/transactions?page=1&pageSize=5': { accountId: me, items: [{ amount: -20, transactionType: 'enrollment', courseTitleAr: 'التصوير', courseTitleEn: 'Photo', createdAt: '2026-12-01T10:00:00Z' }] },
  '/me/enrollments?page=1&pageSize=20': { accountId: me, totalCount: 1, items: [{ id: enrollmentId, titleAr: 'التصوير', titleEn: 'Photo', status: 'active', instructorName: 'أحمد', enrolledAt: '2026-12-01T10:00:00Z', completedAt: null }] },
  [`/me/enrollments/${enrollmentId}/version-state`]: { enrollmentId, progressPercentage: 60, earnedItemCount: 3, requiredItemCount: 5 },
  '/me/enrollments/purchase-availability': { accountId: me, enabled: true, cost: 20 },
  '/me/certificates?page=1&pageSize=20': { accountId: me, total: 0, items: [] },
  '/me/notifications/unread-count': { accountId: me, unreadCount: 3 },
  '/me/notifications?page=1&pageSize=5': { accountId: me, items: [{ titleAr: 'تم قبول مهمتك', titleEn: 'Task approved', messageAr: 'قبل المدرّب حل المهمة الأولى.', messageEn: 'The instructor approved task 1.', createdAt: '2026-12-02T09:00:00Z', isRead: false }] },
  '/api/courses/mine': [{ titleAr: 'الشعارات', titleEn: 'Logos', reviewStatus: 'approved', publishedVersionId: 'x', enrollmentPaused: false, categoryNameAr: 'التصميم' }],
  '/me/wallet/teaching-summary': { accountId: me, totalEarned: 60 },
  '/api/instructor/dashboard': { accountId: me, learners: { enrolled: 3, completed: 1, inProgress: 2 }, ratings: { average: 4.5, total: 2 } },
};
const backend = (overrides = {}) => { const seen = []; return { seen, fetcher: async (url, options) => {
  const path = url.replace('https://site.example/backend', ''); seen.push({ path, cookie: options.headers.Cookie });
  const body = path in overrides ? overrides[path] : routes[path];
  return body === undefined ? new Response('{}', { status: 403 }) : new Response(JSON.stringify(body), { status: 200 });
} }; };

test('account summary is read with only the identity cookie and the caller\'s own data', async () => {
  const { seen, fetcher } = backend();
  const load = createAccountLoader('https://site.example/backend/auth/session', { fetcher });
  const a = await load({ cookie: 'other=1; Esham.Identity=abc', accountId: me, role: 'both', language: 'ar' });
  assert.equal(a.points.balance, 40); assert.equal(a.unreadNotifications, 3);
  assert.equal(a.enrolledCourses.items[0].title, 'التصوير'); assert.equal(a.teachingCourses[0].title, 'الشعارات');
  assert.equal(a.teachingPointsEarned, 60); assert.equal(a.teachingStats.learnersEnrolled, 3);
  assert.ok(seen.every(x => x.cookie === 'Esham.Identity=abc'));
});

test('summary includes course progress, recent notifications and whether the next enrollment is affordable', async () => {
  const { fetcher } = backend();
  const a = await createAccountLoader('https://site.example/backend/auth/session', { fetcher })({ cookie: 'Esham.Identity=abc', accountId: me, role: 'learner', language: 'ar' });
  assert.deepEqual(a.enrolledCourses.items[0], { title: 'التصوير', status: 'active', instructor: 'أحمد', enrolledOn: '2026-12-01', completedOn: null, progressPercent: 60, completedItems: 3, requiredItems: 5 });
  assert.deepEqual(a.recentNotifications, [{ title: 'تم قبول مهمتك', message: 'قبل المدرّب حل المهمة الأولى.', date: '2026-12-02', read: false }]);
  assert.deepEqual(a.enrollment, { open: true, costPoints: 20, canAffordNextEnrollment: true });
});

test('progress naming another enrollment is dropped, and instructors do not query enrollment availability', async () => {
  const { seen, fetcher } = backend({ [`/me/enrollments/${enrollmentId}/version-state`]: { enrollmentId: 'cccccccc-0000-4000-8000-000000000003', progressPercentage: 99 } });
  const a = await createAccountLoader('https://site.example/backend/auth/session', { fetcher })({ cookie: 'Esham.Identity=abc', accountId: me, role: 'instructor', language: 'en' });
  assert.equal(a.enrolledCourses.items[0].progressPercent, undefined);
  assert.equal(a.enrollment, undefined);
  assert.ok(!seen.some(x => x.path.includes('purchase-availability')));
  assert.equal(a.recentNotifications[0].title, 'Task approved');
});

test('learners do not query teaching data; foreign or missing data is dropped', async () => {
  const { seen, fetcher } = backend({ '/me/wallet': { accountId: 'someone-else', balance: 999 } });
  const a = await createAccountLoader('https://site.example/backend/auth/session', { fetcher })({ cookie: 'Esham.Identity=abc', accountId: me, role: 'learner' });
  assert.equal(a.points, undefined);
  assert.ok(!seen.some(x => /instructor|mine|teaching/.test(x.path)));
  assert.equal(await createAccountLoader('https://site.example/backend/auth/session', { fetcher })({ cookie: 'x=1', accountId: me, role: 'learner' }), null);
});
