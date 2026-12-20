import { Link, Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../auth/AuthContext.jsx';
import { useSubmit } from '../lib/useSubmit.js';
import { FormError } from './FormError.jsx';

/** The frame around every signed-in page. Anyone else is sent to sign in, and then back. */
export function Layout() {
  const { user, logout } = useAuth();
  const { submit, busy, error } = useSubmit(logout);
  const { pathname, search } = useLocation();

  if (!user) return <Navigate to="/login" state={{ from: pathname + search }} replace />;

  return (
    <>
      <header className="topbar">
        <Link to="/" className="wordmark">
          Lapse
        </Link>
        <span className="user">{user.name}</span>
        <button type="button" disabled={busy} onClick={() => submit()}>
          Sign out
        </button>
      </header>
      <main className="page">
        <FormError error={error} />
        <Outlet />
      </main>
    </>
  );
}
