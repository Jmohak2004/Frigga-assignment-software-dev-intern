import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';

const AuthContext = createContext(null);

export const useAuth = () => useContext(AuthContext);

/** Holds the signed-in user: undefined while checking, null when signed out. */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined);
  const [startupError, setStartupError] = useState(null);

  useEffect(() => {
    api('GET', '/auth/me')
      .then((data) => setUser(data.user))
      .catch((err) => (err.status === 401 ? setUser(null) : setStartupError(err)));
  }, []);

  /** Returns true if the error meant the session ended, which sends the user to sign in. */
  const handleExpiredSession = useCallback(
    (error) => {
      if (error.status !== 401 || !user) return false;
      setUser(null);
      return true;
    },
    [user],
  );

  const value = useMemo(
    () => ({
      user,
      handleExpiredSession,
      async login(credentials) {
        setUser((await api('POST', '/auth/login', { body: credentials })).user);
      },
      async register(details) {
        setUser((await api('POST', '/auth/register', { body: details })).user);
      },
      async logout() {
        await api('POST', '/auth/logout');
        setUser(null);
      },
    }),
    [user, handleExpiredSession],
  );

  if (startupError) {
    return (
      <main className="page narrow">
        <h1>Lapse is unavailable</h1>
        <p>{startupError.message}</p>
        <button type="button" onClick={() => window.location.reload()}>
          Try again
        </button>
      </main>
    );
  }
  if (user === undefined) return null;
  return <AuthContext value={value}>{children}</AuthContext>;
}
