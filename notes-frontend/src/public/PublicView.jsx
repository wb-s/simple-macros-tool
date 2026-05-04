import { useState, useEffect } from 'react';
import { getPublicNote } from '../api.js';
import './PublicView.css';

export default function PublicView({ shareToken }) {
  const [note, setNote] = useState(null);
  const [error, setError] = useState(null);
  const [collapsed, setCollapsed] = useState({});

  useEffect(() => {
    getPublicNote(shareToken)
      .then((data) => {
        setNote(data);
        // Respect the stored collapsed state from the owner
        const init = {};
        for (const e of data.entries) {
          if (e.collapsed) init[e.id] = true;
        }
        setCollapsed(init);
      })
      .catch(() => setError('This page is not available.'));
  }, [shareToken]);

  function toggleCollapsed(id) {
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  if (error) {
    return (
      <div className="pv-error">
        <p>{error}</p>
      </div>
    );
  }

  if (!note) {
    return null;
  }

  return (
    <div className="pv-shell">
      <div className="pv-header">
        <h1 className="pv-title">{note.name}</h1>
        <span className="pv-count">
          {note.entries.length} {note.entries.length === 1 ? 'entry' : 'entries'}
        </span>
      </div>

      <div className="pv-body">
        {note.entries.length === 0 && (
          <p className="pv-empty">No entries yet.</p>
        )}
        {note.entries.map((entry) => {
          const isCollapsed = !!collapsed[entry.id];
          return (
            <div key={entry.id} className="pv-row">
              <button
                className="pv-toggle"
                onClick={() => toggleCollapsed(entry.id)}
                title={isCollapsed ? 'Expand' : 'Collapse'}
              >
                {isCollapsed ? '▶' : '▼'}
              </button>
              <div className={`pv-text-wrapper${isCollapsed ? ' pv-text-wrapper--collapsed' : ''}`}>
                <div className={`pv-text${isCollapsed ? ' pv-text--collapsed' : ''}`}>
                  {entry.raw_text}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <footer className="pv-footer">
        <a
          className="pv-footer-link"
          href={import.meta.env.VITE_FRONTEND_URL ?? '/'}
        >
          Macros App (click here)
        </a>
        <a
          className="pv-footer-link"
          href="https://undergroundstudios.io"
          target="_blank"
          rel="noopener noreferrer"
        >
          By ©undergroundstudios.io 2026
        </a>
      </footer>
    </div>
  );
}
