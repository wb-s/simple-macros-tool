import { useState, useEffect, useRef } from 'react';
import { api, streamChat } from '../api.js';
import './ChatPanel.css';

const PROVIDER_LABELS = { anthropic: 'Claude', openai: 'ChatGPT' };
const PROVIDER_PLACEHOLDERS = { anthropic: 'sk-ant-...', openai: 'sk-...' };

export default function ChatPanel() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [keys, setKeys] = useState([]);
  const [newAnthropicKey, setNewAnthropicKey] = useState('');
  const [newOpenAiKey, setNewOpenAiKey] = useState('');
  const [savingKey, setSavingKey] = useState(''); // '' | 'anthropic' | 'openai'
  const [keyError, setKeyError] = useState({ anthropic: '', openai: '' });
  const [activeProvider, setActiveProvider] = useState(
    () => localStorage.getItem('chat_provider') || 'anthropic',
  );
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    api.listAiKeys().then(setKeys).catch(() => {});
    api.getMessages().then((rows) => setMessages(dbRowsToMessages(rows))).catch(() => {});
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const keyFor = (provider) => keys.find((k) => k.provider === provider);
  const hasKey = !!keyFor(activeProvider);

  const handleProviderChange = (provider) => {
    setActiveProvider(provider);
    localStorage.setItem('chat_provider', provider);
  };

  const send = async () => {
    const text = input.trim();
    if (!text || streaming) return;

    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: text }]);
    setStreaming(true);
    setMessages((prev) => [
      ...prev,
      { role: 'assistant', content: '', streaming: true, toolCalls: [] },
    ]);

    try {
      await streamChat(
        text,
        activeProvider,
        (chunk) => {
          if (chunk.type === 'text') {
            setMessages((prev) => {
              const next = [...prev];
              const last = { ...next[next.length - 1] };
              last.content += chunk.content;
              next[next.length - 1] = last;
              return next;
            });
          } else if (chunk.type === 'tool_call') {
            setMessages((prev) => {
              const next = [...prev];
              const last = { ...next[next.length - 1] };
              last.toolCalls = [...(last.toolCalls || []), chunk.tool];
              next[next.length - 1] = last;
              return next;
            });
          } else if (chunk.type === 'error') {
            setMessages((prev) => {
              const next = [...prev];
              const last = { ...next[next.length - 1] };
              last.content = chunk.content;
              last.error = true;
              next[next.length - 1] = last;
              return next;
            });
          }
        },
        () => {
          setMessages((prev) => {
            const next = [...prev];
            const last = { ...next[next.length - 1] };
            last.streaming = false;
            next[next.length - 1] = last;
            return next;
          });
          setStreaming(false);
        },
        (err) => {
          console.error('Chat error:', err);
          setStreaming(false);
        },
      );
    } catch (err) {
      setMessages((prev) => {
        const next = [...prev];
        const last = { ...next[next.length - 1] };
        last.content = err.message.includes('400')
          ? `No ${PROVIDER_LABELS[activeProvider]} API key configured. Add one in settings.`
          : 'Something went wrong. Please try again.';
        last.error = true;
        last.streaming = false;
        next[next.length - 1] = last;
        return next;
      });
      setStreaming(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const saveKey = async (provider, keyValue) => {
    if (!keyValue.trim()) return;
    setSavingKey(provider);
    setKeyError((prev) => ({ ...prev, [provider]: '' }));
    try {
      const key = await api.storeAiKey(provider, keyValue.trim());
      setKeys((prev) => [...prev.filter((k) => k.provider !== provider), key]);
      if (provider === 'anthropic') setNewAnthropicKey('');
      else setNewOpenAiKey('');
    } catch (err) {
      setKeyError((prev) => ({
        ...prev,
        [provider]: err.message.includes('Invalid') ? 'Invalid API key.' : 'Could not save key. Try again.',
      }));
    } finally {
      setSavingKey('');
    }
  };

  const clearConversation = async () => {
    try {
      await api.clearMessages();
      setMessages([]);
    } catch (err) {
      console.error('Failed to clear messages:', err);
    }
  };

  const removeKey = async (provider) => {
    try {
      await api.deleteAiKey(provider);
      setKeys((prev) => prev.filter((k) => k.provider !== provider));
    } catch (err) {
      console.error('Failed to remove key:', err);
    }
  };

  return (
    <div className="chat-panel">
      <div className="chat-header">
        <div className="chat-header-left">
          <span className="chat-title">Agent</span>
          <span className="chat-provider-badge">{PROVIDER_LABELS[activeProvider]}</span>
        </div>
        <button
          className="chat-settings-btn"
          onClick={() => setShowSettings((s) => !s)}
          title="API key settings"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </div>

      {showSettings && (
        <div className="chat-settings">
          <p className="chat-settings-label">Active Provider</p>
          <div className="chat-provider-toggle">
            {['anthropic', 'openai'].map((p) => (
              <button
                key={p}
                className={activeProvider === p ? 'active' : ''}
                onClick={() => handleProviderChange(p)}
              >
                {PROVIDER_LABELS[p]}
              </button>
            ))}
          </div>

          {['anthropic', 'openai'].map((p) => {
            const saved = keyFor(p);
            const newVal = p === 'anthropic' ? newAnthropicKey : newOpenAiKey;
            const setNewVal = p === 'anthropic' ? setNewAnthropicKey : setNewOpenAiKey;
            return (
              <div key={p} className="chat-key-section">
                <p className="chat-settings-label">{PROVIDER_LABELS[p]} Key</p>
                {saved ? (
                  <div className="chat-key-row">
                    <span className="chat-key-hint">sk-...{saved.key_hint}</span>
                    <button className="chat-key-remove chat-key-remove--neutral" onClick={() => removeKey(p)}>
                      Remove
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="chat-key-input-row">
                      <input
                        className="chat-key-input"
                        type="password"
                        placeholder={PROVIDER_PLACEHOLDERS[p]}
                        value={newVal}
                        onChange={(e) => setNewVal(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && saveKey(p, newVal)}
                      />
                      <button
                        className="chat-key-save"
                        onClick={() => saveKey(p, newVal)}
                        disabled={savingKey === p || !newVal.trim()}
                      >
                        {savingKey === p ? '...' : 'Save'}
                      </button>
                    </div>
                    {keyError[p] && <p className="chat-key-error">{keyError[p]}</p>}
                  </>
                )}
              </div>
            );
          })}

          <p className="chat-settings-note">
            Keys are encrypted at rest and never returned to the browser.
          </p>
          {messages.length > 0 && (
            <button className="chat-key-remove chat-key-remove--neutral" onClick={clearConversation}>
              Clear conversation
            </button>
          )}
        </div>
      )}

      <div className="chat-body" onClick={() => {
        const isMobile = window.matchMedia('(max-width: 768px)').matches;
        if (isMobile) return;
        if (window.getSelection()?.toString()) return;
        inputRef.current?.focus();
      }}>
        {messages.length === 0 ? (
          <div className="chat-placeholder">
            <div className="chat-placeholder-icon">✦</div>
            <p className="chat-placeholder-text">
              Ask the agent anything about your notes, get summaries of workout or meal trends, or
              request follow-up actions.
            </p>
            {!hasKey && (
              <button className="chat-setup-btn" onClick={() => setShowSettings(true)}>
                Set up API key →
              </button>
            )}
          </div>
        ) : (
          <div className="chat-messages">
            {messages.map((msg, i) => (
              <div key={i} className={`chat-message chat-message--${msg.role}`}>
                {msg.toolCalls?.length > 0 && (
                  <div className="chat-tool-calls">
                    {msg.toolCalls.map((tool, j) => (
                      <span key={j} className="chat-tool-call">
                        Using {tool.replace(/_/g, ' ')}…
                      </span>
                    ))}
                  </div>
                )}
                <div className={`chat-bubble${msg.error ? ' chat-bubble--error' : ''}`}>
                  {msg.content || (msg.streaming ? <span className="chat-cursor" /> : '')}
                </div>
              </div>
            ))}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      <div className="chat-footer">
        <div className="chat-input-wrap">
          <input
            ref={inputRef}
            className="chat-input"
            placeholder={hasKey ? 'Ask anything…' : 'Add an API key to start…'}
            aria-label="Ask AI assistant"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={streaming || !hasKey}
          />
          <button
            className="chat-send"
            onClick={send}
            disabled={streaming || !input.trim() || !hasKey}
          >
            ↑
          </button>
        </div>
      </div>
    </div>
  );
}

// Reconstruct frontend message format from flat DB rows.
// Consecutive tool_call rows are grouped into the toolCalls array
// of the assistant message that follows them.
function dbRowsToMessages(rows) {
  const messages = [];
  let pendingToolCalls = [];

  for (const row of rows) {
    if (row.role === 'tool_call') {
      pendingToolCalls.push(row.content);
    } else if (row.role === 'assistant') {
      messages.push({
        role: 'assistant',
        content: row.content,
        toolCalls: pendingToolCalls,
        streaming: false,
      });
      pendingToolCalls = [];
    } else {
      // user message — flush any orphaned tool calls first (shouldn't happen)
      pendingToolCalls = [];
      messages.push({ role: 'user', content: row.content });
    }
  }

  return messages;
}
