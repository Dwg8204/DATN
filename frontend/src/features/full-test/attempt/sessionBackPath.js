export function sessionBackPath(session) {
  if (!session) return null;
  return '/full-test/' + (session.status === 'IN_PROGRESS' ? 'session/' : 'result/') + session.sessionId;
}
