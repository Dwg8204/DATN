import { useLocation, useNavigate } from 'react-router-dom';

export function useAskAssistant() {
  const location = useLocation();
  const navigate = useNavigate();
  return (prompt, { href, attemptId, questionKey } = {}) => {
    const target = new URL(href ?? location.pathname + location.search, window.location.origin);
    target.searchParams.set('chat', '1');
    if (attemptId) target.searchParams.set('attemptId', attemptId);
    if (questionKey) target.searchParams.set('questionKey', questionKey);
    navigate(target.pathname + target.search, {
      replace: !href,
      state: { assistantPrompt: prompt },
    });
  };
}
