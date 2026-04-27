import { useState, useEffect, useRef } from 'react';
import { api, streamChat } from '../api.js';
import './ChatPanel.css';

const PROVIDER_LABELS = { anthropic: 'Claude', openai: 'ChatGPT' };
const PROVIDER_PLACEHOLDERS = { anthropic: 'sk-ant-...', openai: 'sk-...' };

function loadLocalState() {
  try {
    return {
      activeProvider: localStorage.getItem('chat_provider') || 'anthropic',
      keySource: JSON.parse(localStorage.getItem('chat_key_source') || 'null') || {
        anthropic: 'app',
        openai: 'app',
      },
    };
  } catch {
    return { activeProvider: 'anthropic', keySource: { anthropic: 'app', openai: 'app' } };
  }
}

export default function ChatPanel({ style }) {
  const local = loadLocalState();
  const [messages, setMessages] = useState([]);
  const [messagesLoaded, setMessagesLoaded] = useState(false);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [keys, setKeys] = useState([]);
  const [newAnthropicKey, setNewAnthropicKey] = useState('');
  const [newOpenAiKey, setNewOpenAiKey] = useState('');
  const [savingKey, setSavingKey] = useState('');
  const [keyError, setKeyError] = useState({ anthropic: '', openai: '' });
  const [activeProvider, setActiveProvider] = useState(local.activeProvider);
  const [keySource, setKeySource] = useState(local.keySource);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const didFirstScroll = useRef(false);

  useEffect(() => {
    api.listAiKeys().then(setKeys).catch(() => {});
    api.getMessages()
      .then((rows) => setMessages(dbRowsToMessages(rows)))
      .catch(() => {})
      .finally(() => setMessagesLoaded(true));
  }, []);

  useEffect(() => {
    if (messages.length === 0) return;
    const behavior = didFirstScroll.current ? 'smooth' : 'instant';
    didFirstScroll.current = true;
    bottomRef.current?.scrollIntoView({ behavior });
  }, [messages]);

  const keyFor = (provider) => keys.find((k) => k.provider === provider);
  const activeKeySource = keySource[activeProvider];
  const hasKey = activeKeySource === 'app' || !!keyFor(activeProvider);

  const handleProviderChange = (provider) => {
    setActiveProvider(provider);
    localStorage.setItem('chat_provider', provider);
  };

  const handleKeySourceChange = (provider, source) => {
    const next = { ...keySource, [provider]: source };
    setKeySource(next);
    localStorage.setItem('chat_key_source', JSON.stringify(next));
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
        activeKeySource,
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
        if (err.message.includes('400')) {
          last.content =
            activeKeySource === 'app'
              ? 'App AI access is not configured. Add your own key in settings.'
              : `No ${PROVIDER_LABELS[activeProvider]} API key configured. Add one in settings.`;
        } else {
          last.content = 'Something went wrong. Please try again.';
        }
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

  const saved = keyFor(activeProvider);
  const newKeyVal = activeProvider === 'anthropic' ? newAnthropicKey : newOpenAiKey;
  const setNewKeyVal = activeProvider === 'anthropic' ? setNewAnthropicKey : setNewOpenAiKey;

  return (
    <div className="chat-panel" style={style} data-tutorial="chat-panel">
      <div className="chat-header" data-tutorial="chat-header">
        <div className="chat-header-left">
          <span className="chat-title">Agent</span>
          <span className="chat-provider-badge">{PROVIDER_LABELS[activeProvider]}</span>
        </div>
        <button
          className="chat-settings-btn"
          onClick={() => setShowSettings((s) => !s)}
          title="Settings"
          data-tutorial="chat-settings-btn"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </div>

      {showSettings && (
        <div className="chat-settings" data-tutorial="chat-settings-dropdown">
          <p className="chat-settings-label">Provider</p>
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

          <p className="chat-settings-label">Key</p>
          <div className="chat-provider-toggle">
            {['app', 'own'].map((src) => (
              <button
                key={src}
                className={activeKeySource === src ? 'active' : ''}
                onClick={() => handleKeySourceChange(activeProvider, src)}
              >
                {src === 'app' ? 'App provided' : 'Own key'}
              </button>
            ))}
          </div>

          {activeKeySource === 'own' && (
            <div className="chat-key-section">
              {saved ? (
                <div className="chat-key-row">
                  <span className="chat-key-hint">sk-...{saved.key_hint}</span>
                  <button className="chat-key-remove chat-key-remove--neutral" onClick={() => removeKey(activeProvider)}>
                    Remove
                  </button>
                </div>
              ) : (
                <>
                  <div className="chat-key-input-row">
                    <input
                      className="chat-key-input"
                      type="password"
                      placeholder={PROVIDER_PLACEHOLDERS[activeProvider]}
                      value={newKeyVal}
                      onChange={(e) => setNewKeyVal(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && saveKey(activeProvider, newKeyVal)}
                    />
                    <button
                      className="chat-key-save"
                      onClick={() => saveKey(activeProvider, newKeyVal)}
                      disabled={savingKey === activeProvider || !newKeyVal.trim()}
                    >
                      {savingKey === activeProvider ? '...' : 'Save'}
                    </button>
                  </div>
                  {keyError[activeProvider] && (
                    <p className="chat-key-error">{keyError[activeProvider]}</p>
                  )}
                  <p className="chat-settings-note">
                    Your key is encrypted at rest and never returned to the browser.
                  </p>
                </>
              )}
            </div>
          )}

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
        {messagesLoaded && messages.length === 0 ? (
          <div className="chat-placeholder">
            <div className="chat-placeholder-icon">✦</div>
            <p className="chat-placeholder-text">
              Ask the agent anything about your notes, get summaries of workout or meal trends, or
              request follow-up actions.
            </p>
            {!hasKey && (
              <button className="chat-setup-btn" onClick={() => {
                handleKeySourceChange(activeProvider, 'own');
                setShowSettings(true);
              }}>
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
      pendingToolCalls = [];
      messages.push({ role: 'user', content: row.content });
    }
  }

  return messages;
}
