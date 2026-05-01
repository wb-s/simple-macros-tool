import { useState } from 'react';
import './LegalPage.css';
import './FeedbackPage.css';

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8000';

export default function FeedbackPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState(null); // null | 'sending' | 'sent' | 'error'
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (!message.trim()) return;
    setStatus('sending');
    setError('');
    try {
      const res = await fetch(`${BASE}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), email: email.trim() || null, message: message.trim(), website: '' }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || 'Something went wrong');
      }
      setStatus('sent');
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
      setStatus('error');
    }
  }

  return (
    <div className="legal-page">
      <div className="legal-container">
        <a className="legal-back" href="/">← Back to app</a>
        <h1 className="legal-title">Feedback</h1>
        <p className="feedback-intro">
          Provide your feedback and we will make the app better. We read every message.
        </p>

        {status === 'sent' ? (
          <div className="feedback-success">
            <p>Thanks for your feedback — we'll be in touch if we have questions.</p>
          </div>
        ) : (
          <form className="feedback-form" onSubmit={handleSubmit}>
            {/* Honeypot — hidden from real users, bots fill it in */}
            <input
              type="text"
              name="website"
              style={{ display: 'none' }}
              tabIndex={-1}
              autoComplete="off"
              readOnly
            />

            <label className="feedback-label" htmlFor="fb-name">Name <span className="feedback-optional">(optional)</span></label>
            <input
              id="fb-name"
              className="feedback-input"
              type="text"
              placeholder="Your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={status === 'sending'}
              maxLength={200}
            />

            <label className="feedback-label" htmlFor="fb-email">Email <span className="feedback-optional">(optional — include if you'd like a reply)</span></label>
            <input
              id="fb-email"
              className="feedback-input"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={status === 'sending'}
              maxLength={320}
            />

            <label className="feedback-label" htmlFor="fb-message">Message</label>
            <textarea
              id="fb-message"
              className="feedback-input feedback-textarea"
              placeholder="What's on your mind?"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              required
              disabled={status === 'sending'}
              maxLength={5000}
            />
            <span className="feedback-char-count">{message.length} / 5000</span>

            {status === 'error' && <p className="feedback-error">{error}</p>}

            <button
              className="feedback-submit"
              type="submit"
              disabled={status === 'sending' || !message.trim()}
            >
              {status === 'sending' ? 'Sending…' : 'Send feedback'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
