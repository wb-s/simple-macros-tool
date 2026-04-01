import { useState } from 'react';
import { useAuth } from './AuthContext.jsx';
import './AuthPage.css';

const PASSWORD_RULES = [
  { id: 'length',  label: 'At least 8 characters',  test: (p) => p.length >= 8 },
  { id: 'upper',   label: 'One uppercase letter',    test: (p) => /[A-Z]/.test(p) },
  { id: 'lower',   label: 'One lowercase letter',    test: (p) => /[a-z]/.test(p) },
  { id: 'number',  label: 'One number',              test: (p) => /[0-9]/.test(p) },
  { id: 'special', label: 'One special character',   test: (p) => /[^A-Za-z0-9]/.test(p) },
];

function validatePassword(password) {
  return PASSWORD_RULES.every((r) => r.test(password));
}

export default function ResetPasswordPage() {
  const { recoveryMode, updatePassword } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    if (!validatePassword(password)) {
      setError('Password does not meet the requirements below.');
      return;
    }
    setLoading(true);
    try {
      await updatePassword(password);
      setDone(true);
    } catch (err) {
      setError(err.message ?? 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div className="auth-backdrop">
        <div className="auth-card">
          <h1 className="auth-title">Password updated</h1>
          <p className="auth-confirm-msg">Your password has been changed. You can now log in.</p>
          <button className="auth-toggle-btn" onClick={() => (window.location.href = '/')}>
            Go to log in
          </button>
        </div>
      </div>
    );
  }

  if (!recoveryMode) {
    return (
      <div className="auth-backdrop">
        <div className="auth-card">
          <h1 className="auth-title">Reset your password</h1>
          <p className="auth-confirm-msg">Verifying your reset link…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-backdrop">
      <div className="auth-card">
        <h1 className="auth-title">Set a new password</h1>
        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="auth-label" htmlFor="reset-password">
            New password
          </label>
          <input
            id="reset-password"
            className="auth-input"
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {password.length > 0 && (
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
          {error && <p className="auth-error">{error}</p>}
          <button className="auth-submit-btn" type="submit" disabled={loading}>
            {loading ? 'Please wait…' : 'Update password'}
          </button>
        </form>
      </div>
    </div>
  );
}
