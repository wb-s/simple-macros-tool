import { useState, useEffect } from 'react';
import { api } from '../api.js';
import './AgreementGate.css';

export default function AgreementGate({ children, onAccepted }) {
  // null = loading, true = accepted, false = needs acceptance
  const [accepted, setAccepted] = useState(null);
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    api.getAgreementStatus()
      .then((data) => setAccepted(data.accepted))
      .catch(() => setAccepted(true)); // fail open — don't block on network error
  }, []);

  useEffect(() => {
    console.log('[tutorial] AgreementGate accepted changed:', accepted);
    if (accepted === true) onAccepted?.();
  }, [accepted]);

  const handleAccept = async () => {
    setAccepting(true);
    try {
      await api.acceptAgreements();
      setAccepted(true);
    } catch {
      setAccepting(false);
    }
  };

  if (accepted === null) return null;

  return (
    <>
      {children}
      {!accepted && (
        <div className="agreement-overlay">
          <div className="agreement-modal">
            <div className="agreement-icon">✦</div>
            <h2 className="agreement-title">Terms &amp; Privacy</h2>
            <p className="agreement-body">
              Before continuing, please review and accept our{' '}
              <a href="/terms" target="_blank" rel="noopener noreferrer">
                Terms of Service
              </a>{' '}
              and{' '}
              <a href="/privacy" target="_blank" rel="noopener noreferrer">
                Privacy Policy
              </a>
              .
            </p>
            <button
              className="agreement-accept-btn"
              onClick={handleAccept}
              disabled={accepting}
            >
              {accepting ? 'Please wait…' : 'I agree — continue'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
