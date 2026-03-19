import { useState, useRef, useLayoutEffect, useEffect, useCallback } from 'react';
import Line from './Line.jsx';
import InlineEdit from './InlineEdit.jsx';
import { api } from '../api.js';
import './Editor.css';

const FRONTEND_BASE = import.meta.env.VITE_FRONTEND_URL ?? window.location.origin;

const makeLine = (text = '') => ({
  id: crypto.randomUUID(),
  text,
  collapsed: false,
});

// Local precheck — runs at 500ms, checks length only (zero network cost)
function localPrecheck(text, maxLength) {
  if (text.length > maxLength) {
    return [{ field: 'text', message: `Entry exceeds ${maxLength} characters`, token: null }];
  }
  return [];
}

export default function Editor({ file, onSave, onRename, onShareChange, validationSpec }) {
  const [lines, setLines] = useState([]);
  const [selectedLines, setSelectedLines] = useState(new Set());
  const [dragStartIdx, setDragStartIdx] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);
  const [shareCopied, setShareCopied] = useState(false);
  // { [lineId]: { valid: bool, errors: [] } }
  const [validationState, setValidationState] = useState({});

  const lineRefs = useRef([]);
  const pendingFocus = useRef(null);
  const isDragging = useRef(false);
  const skipNextSave = useRef(false);
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const validationSpecRef = useRef(validationSpec);
  validationSpecRef.current = validationSpec;
  const localCheckTimerRef = useRef(null);
  const serverValidateTimerRef = useRef(null);

  // ── Validation helpers ───────────────────────────────────────────────────
  const runLocalCheck = useCallback(() => {
    const spec = validationSpecRef.current;
    if (!spec) return;
    const maxLength = spec.rules?.max_length ?? 10000;
    const next = {};
    for (const line of linesRef.current) {
      const errors = localPrecheck(line.text, maxLength);
      next[line.id] = { valid: errors.length === 0, errors };
    }
    setValidationState(next);
  }, []);

  const runServerValidate = useCallback(async () => {
    const currentLines = linesRef.current;
    if (!currentLines.length) return;
    try {
      const result = await api.validateEntries(
        currentLines.map((l) => ({ id: l.id, text: l.text }))
      );
      setValidationState((prev) => {
        const next = { ...prev };
        for (const r of result.results) {
          next[r.id] = { valid: r.valid, errors: r.errors };
        }
        return next;
      });
    } catch (err) {
      console.error('Server validation failed:', err);
    }
  }, []);

  // Re-validate all lines when the spec version changes
  useEffect(() => {
    if (!validationSpec) return;
    runLocalCheck();
    runServerValidate();
  }, [validationSpec?.version]); // eslint-disable-line react-hooks/exhaustive-deps

  // Validate loaded lines when switching files.
  // Small delay so linesRef is updated after the setLines re-render.
  useEffect(() => {
    if (!file?.id || !validationSpecRef.current) return;
    const t = setTimeout(runServerValidate, 50);
    return () => clearTimeout(t);
  }, [file?.id, runServerValidate]);

  // ── Load lines when file changes ────────────────────────────────────────
  useEffect(() => {
    if (file) {
      setLines(file.lines?.length ? file.lines : [makeLine()]);
    } else {
      setLines([]);
    }
    setSelectedLines(new Set());
    skipNextSave.current = true;
  }, [file?.id]);

  // ── Save lines to parent whenever they change ────────────────────────────
  useEffect(() => {
    if (skipNextSave.current) {
      skipNextSave.current = false;
      return;
    }
    if (file) onSave(file.id, lines);
  }, [lines]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Apply pending cursor focus after DOM updates ─────────────────────────
  useLayoutEffect(() => {
    if (!pendingFocus.current) return;
    const { index, offset } = pendingFocus.current;
    pendingFocus.current = null;

    const el = lineRefs.current[index];
    if (!el) return;

    el.focus();
    const sel = window.getSelection();
    const node = el.firstChild;
    try {
      const range = document.createRange();
      if (node) {
        const len = node.textContent.length;
        const pos = offset === Infinity ? len : Math.min(offset, len);
        range.setStart(node, pos);
      } else {
        range.setStart(el, 0);
      }
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch {
      // Ignore range errors
    }
  });

  // ── Global mouseup ends drag selection ──────────────────────────────────
  useEffect(() => {
    const end = () => { isDragging.current = false; setDragStartIdx(null); };
    window.addEventListener('mouseup', end);
    return () => window.removeEventListener('mouseup', end);
  }, []);

  // ── Global click hides context menu ─────────────────────────────────────
  useEffect(() => {
    const hide = () => setContextMenu(null);
    window.addEventListener('click', hide);
    return () => window.removeEventListener('click', hide);
  }, []);

  // ── Keyboard handler ─────────────────────────────────────────────────────
  const handleKeyDown = useCallback(
    (e, index) => {
      const el = lineRefs.current[index];

      // ── Shift+Enter: insert a newline within the current entry ──────────────
      if (e.key === 'Enter' && e.shiftKey) {
        e.preventDefault();
        const offset = getCursorOffset(el);
        const text = lines[index].text;
        const newText = text.slice(0, offset) + '\n' + text.slice(offset);
        setLines((prev) =>
          prev.map((l, i) => (i === index ? { ...l, text: newText } : l))
        );
        // Cursor lands on the new line, at position 0 of that line
        pendingFocus.current = { index, offset: offset + 1 };
      }

      // ── Enter: create a fresh blank entry above, leave current intact ────────
      else if (e.key === 'Enter') {
        e.preventDefault();
        setLines((prev) => {
          const next = [...prev];
          next.splice(index, 0, makeLine(''));
          return next;
        });
        pendingFocus.current = { index: index, offset: 0 };
      }

      // ── Backspace at start of entry: merge up into previous entry ──────────
      else if (e.key === 'Backspace' && index > 0) {
        if (getCursorOffset(el) === 0 && isSelectionCollapsed()) {
          e.preventDefault();
          const prevText = lines[index - 1].text;
          const currText = lines[index].text;
          setLines((prev) => {
            const next = [...prev];
            next[index - 1] = { ...next[index - 1], text: prevText + currText };
            next.splice(index, 1);
            return next;
          });
          pendingFocus.current = { index: index - 1, offset: prevText.length };
        }
      }

      // ── ArrowUp: jump to previous entry when on first visual line ──────────
      else if (e.key === 'ArrowUp' && index > 0) {
        const sel = window.getSelection();
        if (sel?.rangeCount) {
          const caretRect = sel.getRangeAt(0).getBoundingClientRect();
          const elRect = el.getBoundingClientRect();
          if (caretRect.top <= elRect.top + 4) {
            e.preventDefault();
            pendingFocus.current = { index: index - 1, offset: Infinity };
          }
        }
      }

      // ── ArrowDown: jump to next entry when on last visual line ─────────────
      else if (e.key === 'ArrowDown' && index < lines.length - 1) {
        const sel = window.getSelection();
        if (sel?.rangeCount) {
          const caretRect = sel.getRangeAt(0).getBoundingClientRect();
          const elRect = el.getBoundingClientRect();
          if (caretRect.bottom >= elRect.bottom - 4) {
            e.preventDefault();
            pendingFocus.current = { index: index + 1, offset: 0 };
          }
        }
      }

      // ── Escape: clear entry selection ─────────────────────────────────────
      else if (e.key === 'Escape') {
        setSelectedLines(new Set());
      }
    },
    [lines]
  );

  const handleInput = useCallback((index, text) => {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, text } : l)));

    if (localCheckTimerRef.current) clearTimeout(localCheckTimerRef.current);
    localCheckTimerRef.current = setTimeout(runLocalCheck, 500);

    if (serverValidateTimerRef.current) clearTimeout(serverValidateTimerRef.current);
    serverValidateTimerRef.current = setTimeout(runServerValidate, 3500);
  }, [runLocalCheck, runServerValidate]);

  const handleToggleCollapse = useCallback((index) => {
    setLines((prev) =>
      prev.map((l, i) => (i === index ? { ...l, collapsed: !l.collapsed } : l))
    );
  }, []);

  // ── Drag selection ───────────────────────────────────────────────────────
  const handleLineMouseDown = useCallback((e, index) => {
    if (e.target.closest('[contenteditable]') || e.target.closest('button')) return;
    e.preventDefault();
    isDragging.current = true;
    setDragStartIdx(index);
    setSelectedLines(new Set([index]));
  }, []);

  const handleLineMouseEnter = useCallback(
    (index) => {
      if (!isDragging.current || dragStartIdx === null) return;
      const start = Math.min(dragStartIdx, index);
      const end = Math.max(dragStartIdx, index);
      const next = new Set();
      for (let i = start; i <= end; i++) next.add(i);
      setSelectedLines(next);
    },
    [dragStartIdx]
  );

  // ── Context menu ─────────────────────────────────────────────────────────
  const handleLineContextMenu = useCallback(
    (e, index) => {
      if (selectedLines.size > 0 && selectedLines.has(index)) {
        e.preventDefault();
        setContextMenu({ x: e.clientX, y: e.clientY });
      }
    },
    [selectedLines]
  );

  const handleCopy = useCallback(async () => {
    const sorted = [...selectedLines].sort((a, b) => a - b);
    const text = sorted.map((i) => lines[i]?.text ?? '').join('\n');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setContextMenu(null);
  }, [selectedLines, lines]);

  // ── Share toggle ─────────────────────────────────────────────────────────
  const handleShareToggle = useCallback(async () => {
    if (!file) return;
    try {
      const next = !file.isPublic;
      const updated = await api.setNoteSharing(file.workspaceId, file.id, next);
      onShareChange(file.id, updated.is_public, updated.share_token);
    } catch (err) {
      console.error('Share toggle failed:', err);
    }
  }, [file, onShareChange]);

  // Copy link — synchronous click so clipboard access is never blocked
  const handleCopyLink = useCallback(() => {
    const url = `${FRONTEND_BASE}/share/${file.shareToken}`;
    const ta = document.createElement('textarea');
    ta.value = url;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 2500);
  }, [file]);

  // ── Render ───────────────────────────────────────────────────────────────
  if (!file) {
    return (
      <div className="editor editor--empty">
        <p>Select a file to start editing</p>
      </div>
    );
  }

  return (
    <div
      className="editor"
      onMouseDown={() => { setSelectedLines(new Set()); setContextMenu(null); }}
    >
      <div className="editor-header">
        <InlineEdit
          value={file.name}
          onCommit={onRename}
          trigger="click"
          className="editor-filename"
          inputClassName="editor-filename-input"
        />
        <span className="editor-hint">
          {lines.length} {lines.length === 1 ? 'entry' : 'entries'}
        </span>
        {file.isPublic && (
          <button
            className="share-btn share-btn--copy"
            onClick={handleCopyLink}
            title="Copy public link"
          >
            {shareCopied ? 'Copied!' : 'Copy link'}
          </button>
        )}
        <button
          className={`share-btn${file.isPublic ? ' share-btn--active' : ''}`}
          onClick={handleShareToggle}
          title={file.isPublic ? 'Make private' : 'Make public'}
        >
          {file.isPublic ? 'Public' : 'Share'}
        </button>
      </div>

      <div className="editor-body">
        {lines.map((line, index) => (
          <Line
            key={line.id}
            line={line}
            index={index}
            isSelected={selectedLines.has(index)}
            validationErrors={validationState[line.id]?.errors ?? []}
            ref={(el) => { lineRefs.current[index] = el; }}
            onToggleCollapse={() => handleToggleCollapse(index)}
            onInput={handleInput}
            onKeyDown={(e) => handleKeyDown(e, index)}
            onMouseDown={(e) => handleLineMouseDown(e, index)}
            onMouseEnter={() => handleLineMouseEnter(index)}
            onContextMenu={(e) => handleLineContextMenu(e, index)}
          />
        ))}
      </div>

      {contextMenu && (
        <div
          className="context-menu"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <button className="context-menu-item" onClick={handleCopy}>
            Copy {selectedLines.size} {selectedLines.size === 1 ? 'entry' : 'entries'}
          </button>
        </div>
      )}
    </div>
  );
}

function getCursorOffset(el) {
  const sel = window.getSelection();
  if (!sel?.rangeCount) return 0;
  const range = sel.getRangeAt(0);
  try {
    const preRange = document.createRange();
    preRange.setStart(el, 0);
    preRange.setEnd(range.startContainer, range.startOffset);
    return preRange.toString().length;
  } catch {
    return 0;
  }
}

function isSelectionCollapsed() {
  const sel = window.getSelection();
  return !sel || sel.isCollapsed;
}
