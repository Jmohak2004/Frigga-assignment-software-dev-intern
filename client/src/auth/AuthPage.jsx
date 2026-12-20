import { Link, Navigate, useLocation } from 'react-router';
import { Field } from '../components/Field.jsx';
import { FormError } from '../components/FormError.jsx';
import { useSubmit } from '../lib/useSubmit.js';
import { useAuth } from './AuthContext.jsx';

const COPY = {
  login: {
    title: 'Sign in',
    action: 'Sign in',
    switchPrompt: 'New to Lapse?',
    switchLink: 'Create an account',
    switchTo: '/register',
  },
  register: {
    title: 'Create your account',
    action: 'Create account',
    switchPrompt: 'Already have an account?',
    switchLink: 'Sign in',
    switchTo: '/login',
  },
};

export function AuthPage({ mode }) {
  const auth = useAuth();
  const location = useLocation();
  const { submit, busy, error } = useSubmit(auth[mode]);
  const copy = COPY[mode];
  const isNew = mode === 'register';

  // Also runs right after signing in, returning the user to the page they first asked for.
  if (auth.user) return <Navigate to={location.state?.from ?? '/'} replace />;

  function handleSubmit(event) {
    event.preventDefault();
    submit(Object.fromEntries(new FormData(event.currentTarget)));
  }

  return (
    <main className="page narrow">
      <p className="wordmark">Lapse</p>
      <h1>{copy.title}</h1>
      <p className="lede">
        Certificates, domains, keys and licences, in the order they will break things.
      </p>
      <form onSubmit={handleSubmit} noValidate>
        <FormError error={error} />
        {isNew && <Field label="Name" name="name" autoComplete="name" error={error} />}
        <Field label="Email" name="email" type="email" autoComplete="email" error={error} />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete={isNew ? 'new-password' : 'current-password'}
          hint={isNew ? 'At least 10 characters.' : undefined}
          error={error}
        />
        <button className="primary" disabled={busy}>
          {copy.action}
        </button>
      </form>
      <p>
        {copy.switchPrompt}{' '}
        <Link to={copy.switchTo} state={location.state}>
          {copy.switchLink}
        </Link>
      </p>
    </main>
  );
}
