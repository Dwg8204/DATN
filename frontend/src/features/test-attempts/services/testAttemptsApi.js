import api from '../../../services/api.js';
import { API_ENDPOINTS } from '../../../services/endpoint.js';
import i18n from '../../../i18n/index.js';

const silent = { notifyOnError: false };

export const testAttemptsApi = {
  start: ({ testId, attemptId, mode }) => api.post(API_ENDPOINTS.testAttempts.list,
    { testId, attemptId, mode, feedbackLocale: i18n.language?.startsWith('vi') ? 'vi' : 'en' }, silent).then(response => response.data),
  get: (attemptId, signal) => api.get(API_ENDPOINTS.testAttempts.detail(attemptId),
    { ...silent, signal }).then(response => response.data),
  saveProgress: (attemptId, payload) => api.patch(API_ENDPOINTS.testAttempts.progress(attemptId), payload, silent)
    .then(response => response.data),
  submit: (attemptId, payload) => api.post(API_ENDPOINTS.testAttempts.submit(attemptId),
    { ...payload, feedbackLocale: i18n.language?.startsWith('vi') ? 'vi' : 'en' }, silent)
    .then(response => response.data),
  result: (attemptId, signal) => api.get(API_ENDPOINTS.testAttempts.result(attemptId),
    { ...silent, signal }).then(response => response.data),
  partResult: (attemptId, partNumber, signal) => api.get(API_ENDPOINTS.testAttempts.partResult(attemptId, partNumber),
    { ...silent, signal }).then(response => response.data),
  history: ({ page = 1, pageSize = 10, component, mode, search, sort, includeChildren, source, state, signal } = {}) => api.get(API_ENDPOINTS.testAttempts.history, {
    ...silent, signal, params: { page, pageSize, includeChildren, source, state, ...(component ? { component } : {}),
      ...(mode && mode !== 'all' ? { mode } : {}), ...(search?.trim() ? { search: search.trim() } : {}), ...(sort ? { sort } : {}) },
  }).then(response => response.data),
  dashboard: ({ skill = 'all', part = 'all', range = 'all', signal } = {}) =>
    api.get(API_ENDPOINTS.testAttempts.dashboard, { ...silent, signal, params: { skill, part, range } })
      .then(response => response.data),
  states: (testIds, signal) => api.get(API_ENDPOINTS.testAttempts.states, {
    ...silent, signal, params: { testIds: testIds.join(',') },
  }).then(response => response.data),
};
