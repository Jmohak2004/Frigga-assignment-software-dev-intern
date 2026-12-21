import { useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';

/** Wraps a write so it cannot run twice at once, and keeps its error for the form to show. */
export function useSubmit(action) {
  const { handleExpiredSession } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // `busy` drives the interface, but it only changes on the next render. The ref changes at once,
  // so a second click that arrives before then is still ignored. The API's version check is what
  // guarantees one renewal; this only spares the user a pointless conflict message.
  const inFlight = useRef(false);

  async function submit(...args) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await action(...args);
    } catch (err) {
      if (!handleExpiredSession(err)) setError(err);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return { submit, busy, error };
}
