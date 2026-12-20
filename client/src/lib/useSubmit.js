import { useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';

/** Wraps a write so it cannot run twice at once, and keeps its error for the form to show. */
export function useSubmit(action) {
  const { handleExpiredSession } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function submit(...args) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action(...args);
    } catch (err) {
      if (!handleExpiredSession(err)) setError(err);
    } finally {
      setBusy(false);
    }
  }

  return { submit, busy, error };
}
