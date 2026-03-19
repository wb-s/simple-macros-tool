import { useState } from 'react';
import { useAuth } from './AuthContext.jsx';
import './AuthPage.css';

export default function AuthPage() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [registered, setRegistered] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
        // AuthContext updates user state — App re-renders automatically
      } else {
        await signUp(email, password);
        setRegistered(true);
      }
    } catch (err) {
      setError(err.message ?? 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  function toggleMode() {
    setMode((m) => (m === 'login' ? 'register' : 'login'));
    setError(null);
    setRegistered(false);
  }

  if (registered) {
    return (
      <div className="auth-backdrop">
        <div className="auth-card">
          <h1 className="auth-title">Check your email</h1>
          <p className="auth-confirm-msg">
            We sent a confirmation link to <strong>{email}</strong>. Click it to activate your
            account, then come back to log in.
          </p>
          <button className="auth-toggle-btn" onClick={toggleMode}>
            Back to log in
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-backdrop">
      <div className="auth-card">
        <h1 className="auth-title">{mode === 'login' ? 'Log in' : 'Create account'}</h1>

        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="auth-label" htmlFor="auth-email">
            Email
          </label>
          <input
            id="auth-email"
            className="auth-input"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <label className="auth-label" htmlFor="auth-password">
            Password
          </label>
          <input
            id="auth-password"
            className="auth-input"
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          {error && <p className="auth-error">{error}</p>}

          <button className="auth-submit-btn" type="submit" disabled={loading}>
            {loading ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}
          </button>
        </form>

        <p className="auth-switch">
          {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
          <button className="auth-toggle-btn" onClick={toggleMode}>
            {mode === 'login' ? 'Register' : 'Log in'}
          </button>
        </p>
      </div>
    </div>
  );
}
