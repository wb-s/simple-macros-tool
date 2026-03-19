import { useState } from 'react';
import './ChatPanel.css';

export default function ChatPanel() {
  const [input, setInput] = useState('');

  return (
    <div className="chat-panel">
      <div className="chat-header">
        <span className="chat-title">AI Assistant</span>
        <span className="chat-badge">Coming soon</span>
      </div>

      <div className="chat-body">
        <div className="chat-placeholder">
          <div className="chat-placeholder-icon">✦</div>
          <p className="chat-placeholder-text">
            Ask the AI assistant anything about your notes, get summaries of
            sales calls, or request follow-up actions.
          </p>
        </div>
      </div>

      <div className="chat-footer">
        <div className="chat-input-wrap">
          <input
            className="chat-input"
            placeholder="Ask anything…"
            aria-label="Ask AI assistant"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled
          />
          <button className="chat-send" disabled>
            ↑
          </button>
        </div>
      </div>
    </div>
  );
}
