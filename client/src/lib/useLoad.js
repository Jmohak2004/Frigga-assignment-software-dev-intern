import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { api } from './api.js';

/**
 * Loads a GET endpoint and reloads when the path changes. The previous data stays available while
 * the next response is on its way, so lists do not flash empty between filters.
 */
export function useLoad(path) {
  const { handleExpiredSession } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({});
  const request = `${path}#${attempt}`;

  useEffect(() => {
    const controller = new AbortController();
    api('GET', path, { signal: controller.signal })
      .then((data) => setResult({ request, data }))
      .catch((error) => {
        if (controller.signal.aborted || handleExpiredSession(error)) return;
        setResult({ request, error });
      });
    return () => controller.abort();
  }, [path, request, handleExpiredSession]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...result, loading: result.request !== request, reload };
}
