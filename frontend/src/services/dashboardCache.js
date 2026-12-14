import { QueryClient } from '@tanstack/react-query';

// Memory only. Show a cached visit immediately, then verify server-side revisions
// on remount (grading workers and other devices can write without a UI event).
export const dashboardCache = new QueryClient({
  defaultOptions: { queries: {
    gcTime: 15 * 60_000,
    staleTime: 60_000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    retry: false,
  } },
});

export function dashboardWrite(config) {
  if (!/^(post|put|patch|delete)$/i.test(config?.method)) return;
  if (!/\/(?:test-attempts|practice-attempts|full-tests?|me|vocabulary|dictation|profile|study-plans?)(?:\/|$)/.test(config.url)) return;
  if (/\/personalization\/sync$/.test(config.url)) return; // Explicit refresh follows sync.
  dashboardCache.removeQueries({ type: 'inactive' });
  void dashboardCache.invalidateQueries({ type: 'active' });
}
