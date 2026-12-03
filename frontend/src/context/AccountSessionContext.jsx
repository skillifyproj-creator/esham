import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiBase } from '../services/accountApi';
import { loadServerSession, reconcileCategoryProfile } from '../services/categorySelections';
import { suggestUsername, validUsername } from '../services/usernameSuggestion';

export const AccountSessionContext = createContext({ status: 'unconfigured', session: null, refresh: async () => null });
const Context = AccountSessionContext;
export const useAccountSession = () => useContext(Context);

export function onboardingDraft(session, previous = {}) {
  const profile = session.profile;
  const sameAccount = previous.id === profile.id;
  // Retain unfinished form fields only for this account. Stored category GUIDs
  // are an unsaved draft, revalidated against the catalog and server on submit.
  const draft = { ...(sameAccount ? previous : {}), ...profile };
  const pendingPersona = sameAccount && ['learner', 'instructor', 'both'].includes(previous.pendingPersona);
  if ((session.onboardingRequired || pendingPersona) && sameAccount) {
    for (const field of ['role', 'name', 'nameEn', 'username', 'bio', 'avatar', 'customSkills', 'goal', 'learningCategoryIds', 'teachingCategoryIds'])
      if (previous[field] !== undefined) draft[field] = previous[field];
  }
  if (pendingPersona) draft.role = previous.pendingPersona;
  const result = reconcileCategoryProfile({ role: '', name: '', username: '', bio: '', customSkills: [], goal: null, ...draft });
  for (const field of ['role', 'name', 'username', 'bio']) if (typeof result[field] !== 'string') result[field] = '';
  // The sign-up username is the email; offer a valid one the user can edit.
  if (!validUsername(result.username)) result.username = suggestUsername(profile.email || result.username, result.name);
  if (!Array.isArray(result.customSkills)) result.customSkills = [];
  if (!Number.isInteger(result.goal) || result.goal < 0 || result.goal > 3) result.goal = null;
  return result;
}

export function AccountSessionProvider({ children }) {
  const [state, setState] = useState({ status: apiBase ? 'loading' : 'unconfigured', session: null, error: null });
  const generation = useRef(0);
  const identity = useRef({ accountId: null, generation: 0 });
  // Newest in-flight session load. A refresh overtaken by a newer one (e.g. the provider's mount
  // refresh racing the Google completion page) follows the newer result instead of failing.
  const latest = useRef(null);
  const getSessionIdentity = useCallback(() => ({ ...identity.current }), []);
  const invalidate = useCallback(() => {
    generation.current++;
    latest.current = null;
    identity.current = { accountId: null, generation: identity.current.generation + 1 };
    setState({ status: 'anonymous', session: null, error: null });
  }, []);
  const refresh = useCallback(() => {
    const promise = load();
    latest.current = promise;
    return promise;
  }, []);
  const load = async () => {
    const current = ++generation.current;
    try {
      const session = await loadServerSession().catch(error => {
        if (current !== generation.current && latest.current) return null;
        throw error;
      });
      if (current !== generation.current) {
        // Superseded: a newer refresh is running (follow it); after sign-out there is none.
        if (latest.current) return latest.current;
        throw Object.assign(new Error('account_changed'), { code: 'unauthorized' });
      }
      if (identity.current.accountId !== session.profile.id)
        identity.current = { accountId: session.profile.id, generation: identity.current.generation + 1 };
      let previous = {};
      try { previous = JSON.parse(sessionStorage.getItem('esham-onboarding-draft-v1') || '{}'); } catch { /* No cached draft. */ }
      try {
        localStorage.setItem('esham-account-profile-v1', JSON.stringify(session.profile));
        if (session.onboardingRequired) sessionStorage.setItem('esham-onboarding-draft-v1', JSON.stringify(onboardingDraft(session, previous)));
      } catch { /* Persistence does not depend on browser storage. */ }
      setState({ status: 'authenticated', session, error: null });
      window.dispatchEvent(new Event('esham-profile-updated'));
      return session;
    } catch (error) {
      if (current === generation.current) {
        if (error.status === 401)
          identity.current = { accountId: null, generation: identity.current.generation + 1 };
        setState(previous => error.status === 401
          ? { status: 'anonymous', session: null, error }
          : previous.session ? { ...previous, error } : { status: 'error', session: null, error });
        // Cached values never authorize edits; keep unrelated cached fields available
        // for explicit reconciliation rather than deleting the user's profile data.
      }
      throw error;
    }
  };
  useEffect(() => {
    if (!apiBase) return;
    refresh().catch(() => {});
    const focus = () => refresh().catch(() => {});
    window.addEventListener('focus', focus);
    return () => { generation.current++; latest.current = null; window.removeEventListener('focus', focus); };
  }, [refresh]);
  return <Context.Provider value={{ ...state, sessionGeneration: identity.current.generation, getSessionIdentity, refresh, invalidate }}>{children}</Context.Provider>;
}
