import test from 'node:test';
import assert from 'node:assert/strict';
import { serverReason, accountError, AccountApiError } from '../src/services/accountApi.js';

test('server problems become specific, readable reasons', () => {
  assert.equal(serverReason('/auth/register', 400, { errors: { request: ['Password must contain at least 8 characters, a letter, and a number.'] } }), 'weak-password');
  assert.equal(serverReason('/auth/register', 400, { errors: { request: ['A valid email address is required.'] } }), 'invalid-email');
  assert.equal(serverReason('/auth/register', 409, { title: 'An account with this email already exists.' }), 'email-exists');
  assert.equal(serverReason('/auth/login', 401, { title: 'Email or password is incorrect.' }), 'invalid-credentials');
  assert.equal(serverReason('/auth/login', 403, { code: 'email_unconfirmed' }), 'email-unconfirmed');
  assert.equal(serverReason('/auth/verify-email', 400, { code: 'invalid_verification_code' }), 'invalid-code');
  assert.equal(serverReason('/me', 401, undefined), undefined);
});

test('each reason has an Arabic message different from the generic one', () => {
  const generic = accountError(new AccountApiError('request'), 'ar');
  for (const code of ['weak-password', 'invalid-email', 'email-exists', 'invalid-credentials', 'email-unconfirmed', 'invalid-code'])
    assert.notEqual(accountError(new AccountApiError(code), 'ar'), generic, code);
});

test('password rules match the backend policy', async () => {
  const { passwordMeetsPolicy, passwordRequirements } = await import('../src/pages/auth/passwordValidation.js');
  assert.equal(passwordMeetsPolicy('Strong#123'), true);
  for (const weak of ['strong#123', 'STRONG#123', 'Strong#abc', 'Strong1234', 'St#1', 'Strong 123']) assert.equal(passwordMeetsPolicy(weak), false, weak);
  assert.deepEqual(passwordRequirements('abc'), { length: false, upper: false, lower: true, number: false, symbol: false });
});

test('the onboarding username starts from the email name, never the email itself', async () => {
  const { suggestUsername, validUsername } = await import('../src/services/usernameSuggestion.js');
  assert.equal(suggestUsername('sameras@gmail.com'), 'sameras');
  assert.equal(suggestUsername('rahf.osama-234@gmail.com'), 'rahf_osama_234');
  assert.equal(suggestUsername('ab@x.io', 'Samer Ali'), 'samer_ali');
  assert.equal(suggestUsername('a@x.io', 'سمر'), 'user');
  for (const email of ['sameras@gmail.com', 'x@y.z', 'a.very.long.email.address.name@example.com']) assert.ok(validUsername(suggestUsername(email, '')), email);
});
