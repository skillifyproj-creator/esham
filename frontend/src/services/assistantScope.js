// Captured scopes also detect A -> B -> A switches and logout during asynchronous preparation.
// The AI gateway treats an account that has not finished onboarding as a guest, so the request
// announces "guest" too; announcing the real ID would make every answer fail as an account change.
export function assistantScope(account) {
  const id = account.session?.profile?.id || null, generation = account.sessionGeneration;
  return {
    accountId: id && account.session?.onboardingRequired !== true ? id : 'guest',
    current: () => {
      const live = account.getSessionIdentity();
      return live.accountId === id && live.generation === generation;
    },
  };
}
