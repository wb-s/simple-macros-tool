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

export default function Editor({ file, onSave, onRename, onShareChange, validationSpec, isMobile }) {
  const [lines, setLines] = useState([]);
  const [shareCopied, setShareCopied] = useState(false);
  // { [lineId]: { valid: bool, errors: [] } }
  const [validationState, setValidationState] = useState({});
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const [hasFocus, setHasFocus] = useState(false);

  const lineRefs = useRef([]);
  const pendingFocus = useRef(null);
  const skipNextSave = useRef(false);
  const focusedIndexRef = useRef(null);
  const lastEnterRef = useRef(null); // { time, index, insertedAt }
  const fullHeightRef = useRef(document.documentElement.clientHeight);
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

  // ── Mobile: track keyboard height via visualViewport ────────────────────
  useEffect(() => {
    if (!isMobile) return;
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      // fullHeightRef captured at mount (before keyboard open) gives a stable reference
      // height. document.documentElement.clientHeight can shrink on some iOS versions
      // as Safari chrome shows/hides, so we take the max of both for reliability.
      const stableHeight = Math.max(fullHeightRef.current, document.documentElement.clientHeight);
      fullHeightRef.current = stableHeight;
      setKeyboardOffset(Math.max(0, stableHeight - vv.height));
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [isMobile]);

  // ── Load lines when file changes ────────────────────────────────────────
  useEffect(() => {
    if (file) {
      setLines(file.lines?.length ? file.lines : [makeLine()]);
    } else {
      setLines([]);
    }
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

  // ── Direct focus helper for arrow-key navigation ─────────────────────────
  const focusEntry = useCallback((index, offset) => {
    const targetEl = lineRefs.current[index];
    if (!targetEl) return;
    targetEl.focus();
    const sel = window.getSelection();
    const node = targetEl.firstChild;
    try {
      const range = document.createRange();
      if (node) {
        const len = node.textContent.length;
        const pos = offset === Infinity ? len : Math.min(offset, len);
        range.setStart(node, pos);
      } else {
        range.setStart(targetEl, 0);
      }
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch { /* ignore */ }
  }, []);

  const insertEntryAbove = useCallback((index) => {
    setLines((prev) => {
      const next = [...prev];
      next.splice(index, 0, makeLine(''));
      return next;
    });
    pendingFocus.current = { index, offset: 0 };
  }, []);

  // ── Keyboard handler ─────────────────────────────────────────────────────
  const handleKeyDown = useCallback(
    (e, index) => {
      const el = lineRefs.current[index];

      // ── Shift+Enter: create a fresh blank entry above, leave current intact ──
      if (e.key === 'Enter' && e.shiftKey) {
        e.preventDefault();
        lastEnterRef.current = null;
        insertEntryAbove(index);
      }

      // ── Enter: single tap inserts newline; double-tap on mobile creates new entry ─
      else if (e.key === 'Enter') {
        e.preventDefault();
        const now = Date.now();
        const last = lastEnterRef.current;
        if (isMobile && last && last.index === index && now - last.time < 350) {
          // Double-tap: undo the \n from first tap, then create new entry above
          lastEnterRef.current = null;
          setLines((prev) => {
            const next = [...prev];
            const t = next[index].text;
            next[index] = {
              ...next[index],
              text: t.slice(0, last.insertedAt) + t.slice(last.insertedAt + 1),
            };
            return next;
          });
          insertEntryAbove(index);
        } else {
          // Single tap: insert newline
          const offset = getCursorOffset(el);
          const text = lines[index].text;
          const newText = text.slice(0, offset) + '\n' + text.slice(offset);
          setLines((prev) =>
            prev.map((l, i) => (i === index ? { ...l, text: newText } : l))
          );
          pendingFocus.current = { index, offset: offset + 1 };
          lastEnterRef.current = { time: now, index, insertedAt: offset };
        }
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
        const offset = getCursorOffset(el);
        if (!lines[index].text.slice(0, offset).includes('\n')) {
          e.preventDefault();
          focusEntry(index - 1, Infinity);
        }
      }

      // ── ArrowDown: jump to next entry when on last visual line ─────────────
      else if (e.key === 'ArrowDown' && index < lines.length - 1) {
        const offset = getCursorOffset(el);
        if (!lines[index].text.slice(offset).includes('\n')) {
          e.preventDefault();
          focusEntry(index + 1, 0);
        }
      }

    },
    [lines, focusEntry, insertEntryAbove]
  );

  const handleInput = useCallback((index, text) => {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, text } : l)));

    if (localCheckTimerRef.current) clearTimeout(localCheckTimerRef.current);
    localCheckTimerRef.current = setTimeout(runLocalCheck, 500);

    if (serverValidateTimerRef.current) clearTimeout(serverValidateTimerRef.current);
    serverValidateTimerRef.current = setTimeout(runServerValidate, 3500);
  }, [runLocalCheck, runServerValidate]);

  const handleFocus = useCallback((index) => {
    focusedIndexRef.current = index;
    setHasFocus(true);
  }, []);

  const handleBlur = useCallback(() => {
    focusedIndexRef.current = null;
    setHasFocus(false);
  }, []);

  const handleToggleCollapse = useCallback((index) => {
    setLines((prev) =>
      prev.map((l, i) => (i === index ? { ...l, collapsed: !l.collapsed } : l))
    );
  }, []);

  const handlePaste = useCallback((e, index) => {
    e.preventDefault();
    const el = lineRefs.current[index];
    if (!el) return;

    const plain = (e.clipboardData.getData('text/plain') || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n');

    const offset = getCursorOffset(el);
    const currentText = lines[index].text;
    const newText = currentText.slice(0, offset) + plain + currentText.slice(offset);

    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, text: newText } : l)));
    pendingFocus.current = { index, offset: offset + plain.length };
  }, [lines]);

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
    <div className="editor">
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
            validationErrors={validationState[line.id]?.errors ?? []}
            ref={(el) => { lineRefs.current[index] = el; }}
            onToggleCollapse={() => handleToggleCollapse(index)}
            onInput={handleInput}
            onKeyDown={(e) => handleKeyDown(e, index)}
            onPaste={(e) => handlePaste(e, index)}
            onFocus={() => handleFocus(index)}
            onBlur={handleBlur}
          />
        ))}
      </div>

      {isMobile && hasFocus && (
        <div className="mobile-entry-toolbar" style={{ bottom: keyboardOffset > 0 ? keyboardOffset : 56 }}>
          <button
            className="mobile-entry-toolbar-btn"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => {
              const idx = focusedIndexRef.current;
              if (idx !== null) insertEntryAbove(idx);
            }}
          >
            + New entry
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
