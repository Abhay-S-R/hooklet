import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function AuthForm({ mode }) {
  const isRegister = mode === 'register';
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await (isRegister ? register({ email, password }) : login({ email, password }));
      navigate(location.state?.from?.pathname || '/', { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-story">
        <Link className="brand brand-light" to="/">
          <span className="brand-mark" aria-hidden="true">
            H
          </span>
          <span>hooklet</span>
        </Link>
        <div>
          <p className="eyebrow">Webhook workbench</p>
          <h1>
            See the request.
            <br />
            Find the difference.
          </h1>
          <p className="auth-story-copy">
            A quiet place to inspect exactly what your integrations send.
          </p>
        </div>
        <p className="auth-story-foot">Capture first. Understand everything.</p>
      </section>
      <section className="auth-panel">
        <div className="auth-card">
          <p className="eyebrow">{isRegister ? 'Get started' : 'Welcome back'}</p>
          <h2>{isRegister ? 'Create your account' : 'Sign in to Hooklet'}</h2>
          <p className="muted">
            {isRegister
              ? 'Your endpoints and captured requests stay private to your account.'
              : 'Your webhook endpoints are waiting for you.'}
          </p>
          <form className="stack-form" onSubmit={handleSubmit}>
            <label htmlFor="email">Email address</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              minLength={isRegister ? 8 : undefined}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            {error && (
              <p className="inline-error" role="alert">
                {error}
              </p>
            )}
            <button
              type="submit"
              className="button button-primary button-wide"
              disabled={submitting}
            >
              {submitting ? 'Working…' : isRegister ? 'Create account' : 'Sign in'}
            </button>
          </form>
          <p className="auth-switch">
            {isRegister ? 'Already have an account?' : 'New to Hooklet?'}{' '}
            <Link to={isRegister ? '/login' : '/register'}>
              {isRegister ? 'Sign in' : 'Create an account'}
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
