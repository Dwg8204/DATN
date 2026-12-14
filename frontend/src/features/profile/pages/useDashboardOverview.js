import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dashboardCache } from '../../../services/dashboardCache';
import { personalizationApi } from '../../personalization/services/personalizationApi';
import { commentPollDelay } from '../../personalization/services/commentPolling';

export function useDashboardOverview(userId) {
  const synced = useRef(false);
  const query = useQuery({
    queryKey: [userId, 'overview'],
    queryFn: () => personalizationApi.overview(),
    retry: 3,
    retryDelay: count => Math.min(30000, 5000 * 2 ** count),
  }, dashboardCache);
  const [failed, setFailed] = useState(false);
  const { data, isFetching, dataUpdatedAt, refetch } = query;

  useEffect(() => {
    if (isFetching) synced.current = false;
    if (!data || isFetching) return;
    const key = [userId, 'overview'];
    let active = true, timer, attempt = 0, failures = 0;
    const retry = operation => {
      if (!active) return;
      setFailed(true);
      if (failures++ < 3) timer = setTimeout(operation, Math.min(30000, 5000 * 2 ** (failures - 1)));
    };
    const schedule = status => {
      const delay = commentPollDelay(status, attempt++);
      if (delay !== null) timer = setTimeout(poll, delay);
    };
    async function poll() {
      try {
        const comment = await personalizationApi.comment();
        if (!active) return;
        failures = 0;
        setFailed(false);
        if (comment.status !== data.comment?.status) {
          dashboardCache.setQueryData(key, old => old && ({ ...old, comment }));
        } else schedule(comment.status);
      } catch { retry(poll); }
    }
    async function sync() {
      try {
        await personalizationApi.sync();
        if (!active) return;
        const value = await personalizationApi.overview(true);
        if (!active) return;
        setFailed(false);
        dashboardCache.setQueryData(key, value);
      } catch { retry(sync); }
    }
    setFailed(false);
    // Sync once per fresh read, never loop when a plan cannot be created yet.
    if (data.needsSync && query.isFetchedAfterMount && !query.isError && !synced.current) {
      timer = setTimeout(() => { synced.current = true; void sync(); }, 0);
    } else schedule(data.comment?.status);
    return () => { active = false; clearTimeout(timer); };
  }, [userId, data, dataUpdatedAt, isFetching, query.isFetchedAfterMount, query.isError]);

  return {
    overview: data,
    personalizationError: failed || query.isError || query.failureCount > 0,
    retryOverview: () => { synced.current = false; void refetch(); },
  };
}
