import { useState, useRef, useEffect, useCallback } from 'react';
import './InlineEdit.css';

/**
 * Shared inline-edit component.
 * trigger="click"    → single-click to edit  (use for prominent titles)
 * trigger="dblclick" → double-click to edit  (use for list items where click does something else)
 */
export default function InlineEdit({
  value,
  onCommit,
  className = '',
  inputClassName = '',
  trigger = 'dblclick',
  placeholder = '',
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef(null);
  const lastClickRef = useRef(0);

  // Focus + select all when entering edit mode
  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  // Keep draft in sync when value changes externally (e.g. renamed from sidebar)
  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  const commit = () => {
    const trimmed = draft.trim() || value;
    setEditing(false);
    if (trimmed !== value) onCommit(trimmed);
  };

  const startEditing = (e) => {
    e.stopPropagation();
    setDraft(value);
    setEditing(true);
  };

  const handleClick = useCallback((e) => {
    if (trigger === 'click') {
      startEditing(e);
      return;
    }
    // Manual double-click tracking — replaces onDoubleClick, which iOS Safari
    // does not reliably fire from touch events. A span with only onDoubleClick
    // is not treated as interactive by iOS, so taps don't bubble to the parent.
    // With onClick always present the span is interactive, single tap bubbles
    // normally, and a second tap within 300ms enters edit mode.
    const now = Date.now();
    if (now - lastClickRef.current < 300) {
      lastClickRef.current = 0;
      startEditing(e);
    } else {
      lastClickRef.current = now;
    }
  }, [trigger, value]); // eslint-disable-line react-hooks/exhaustive-deps

  if (editing) {
    return (
      <input
        ref={inputRef}
        className={`inline-edit-input ${inputClassName}`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') { setDraft(value); setEditing(false); }
          e.stopPropagation();
        }}
        onClick={(e) => e.stopPropagation()}
        placeholder={placeholder}
      />
    );
  }

  return (
    <span
      className={`inline-edit-label ${className}`}
      onClick={handleClick}
      title={value || placeholder}
    >
      {value || <span className="inline-edit-placeholder">{placeholder}</span>}
    </span>
  );
}
