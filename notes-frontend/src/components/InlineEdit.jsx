import { useState, useRef, useEffect } from 'react';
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
      onClick={trigger === 'click' ? startEditing : undefined}
      onDoubleClick={trigger === 'dblclick' ? startEditing : undefined}
      title={value || placeholder}
    >
      {value || <span className="inline-edit-placeholder">{placeholder}</span>}
    </span>
  );
}
