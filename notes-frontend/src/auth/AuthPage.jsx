import { useState } from 'react';
import { useAuth } from './AuthContext.jsx';
import './AuthPage.css';

const PASSWORD_RULES = [
  { id: 'length',    label: 'At least 8 characters',       test: (p) => p.length >= 8 },
  { id: 'upper',     label: 'One uppercase letter',         test: (p) => /[A-Z]/.test(p) },
  { id: 'lower',     label: 'One lowercase letter',         test: (p) => /[a-z]/.test(p) },
  { id: 'number',    label: 'One number',                   test: (p) => /[0-9]/.test(p) },
  { id: 'special',   label: 'One special character',        test: (p) => /[^A-Za-z0-9]/.test(p) },
];

function validatePassword(password) {
  return PASSWORD_RULES.every((r) => r.test(password));
}

export default function AuthPage({ embedded = false }) {
  const { signIn, signUp, signInWithGitHub, resetPassword } = useAuth();
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'reset'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    if (mode === 'register' && !validatePassword(password)) {
      setError('Password does not meet the requirements below.');
      return;
    }
    if (mode === 'register' && !agreedToTerms) {
      setError('You must accept the Terms of Service and Privacy Policy to register.');
      return;
    }
    setLoading(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
        // AuthContext updates user state — App re-renders automatically
      } else if (mode === 'register') {
        await signUp(email, password);
        setRegistered(true);
      } else {
        await resetPassword(email);
        setResetSent(true);
      }
    } catch (err) {
      setError(err.message ?? 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  function toggleMode() {
    setMode((m) => (m === 'login' ? 'register' : 'login'));
    setEmail('');
    setPassword('');
    setError(null);
    setRegistered(false);
    setResetSent(false);
  }

  function goToReset() {
    setMode('reset');
    setError(null);
    setResetSent(false);
  }

  function goToLogin() {
    setMode('login');
    setError(null);
    setResetSent(false);
  }

  if (resetSent) {
    return (
      <div className={embedded ? 'auth-embedded' : 'auth-backdrop'}>
        <div className={`auth-card${embedded ? ' auth-card--embedded' : ''}`}>
          <h1 className="auth-title">Check your email</h1>
          <p className="auth-confirm-msg">
            We sent a password reset link to <strong>{email}</strong>. Click it to set a new
            password.
          </p>
          <button className="auth-toggle-btn" onClick={goToLogin}>
            Back to log in
          </button>
        </div>
      </div>
    );
  }

  if (registered) {
    return (
      <div className={embedded ? 'auth-embedded' : 'auth-backdrop'}>
        <div className={`auth-card${embedded ? ' auth-card--embedded' : ''}`}>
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

  if (mode === 'reset') {
    return (
      <div className={embedded ? 'auth-embedded' : 'auth-backdrop'}>
        <div className={`auth-card${embedded ? ' auth-card--embedded' : ''}`}>
          <h1 className="auth-title">Reset your password</h1>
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
            {error && <p className="auth-error">{error}</p>}
            <button className="auth-submit-btn" type="submit" disabled={loading}>
              {loading ? 'Please wait…' : 'Send reset link'}
            </button>
          </form>
          <p className="auth-switch">
            <button className="auth-toggle-btn" onClick={goToLogin}>
              Back to log in
            </button>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={embedded ? 'auth-embedded' : 'auth-backdrop'}>
      <div className={`auth-card${embedded ? ' auth-card--embedded' : ''}`}>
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
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          {mode === 'register' && password.length > 0 && (
            <ul className="auth-password-rules">
              {PASSWORD_RULES.map((rule) => (
                <li
                  key={rule.id}
                  className={`auth-password-rule${rule.test(password) ? ' auth-password-rule--met' : ''}`}
                >
                  {rule.test(password) ? '✓' : '·'} {rule.label}
                </li>
              ))}
            </ul>
          )}

          {mode === 'register' && (
            <label className="auth-terms-label">
              <input
                type="checkbox"
                className="auth-terms-checkbox"
                checked={agreedToTerms}
                onChange={(e) => setAgreedToTerms(e.target.checked)}
              />
              <span>
                I agree to the{' '}
                <a href="/terms" target="_blank" rel="noopener noreferrer" className="auth-terms-link">
                  Terms of Service
                </a>{' '}
                and{' '}
                <a href="/privacy" target="_blank" rel="noopener noreferrer" className="auth-terms-link">
                  Privacy Policy
                </a>
              </span>
            </label>
          )}

          {error && <p className="auth-error">{error}</p>}

          <button className="auth-submit-btn" type="submit" disabled={loading}>
            {loading ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}
          </button>
        </form>

        <div className="auth-divider"><span>or</span></div>

        <button className="auth-oauth-btn" onClick={signInWithGitHub} type="button">
          <svg className="auth-oauth-icon" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
          </svg>
          Continue with GitHub
        </button>

        <p className="auth-switch">
          {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
          <button className="auth-toggle-btn" onClick={toggleMode}>
            {mode === 'login' ? 'Register' : 'Log in'}
          </button>
        </p>

        {mode === 'login' && (
          <p className="auth-switch">
            <button className="auth-toggle-btn" onClick={goToReset}>
              Reset your password
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
