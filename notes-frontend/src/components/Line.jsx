import { forwardRef, useLayoutEffect, useRef } from 'react';

const Line = forwardRef(function Line(
  {
    line,
    index,
    validationErrors = [],
    onToggleCollapse,
    onInput,
    onKeyDown,
    onPaste,
    onFocus,
    onBlur,
  },
  ref
) {
  const isInvalid = validationErrors.length > 0;
  const errorTooltip = isInvalid
    ? validationErrors.map((e) => e.message).join('\n')
    : undefined;
  const innerRef = useRef(null);

  // Forward ref to both local ref and parent
  const setRef = (el) => {
    innerRef.current = el;
    if (typeof ref === 'function') ref(el);
    else if (ref) ref.current = el;
  };

  // Sync DOM text from state — runs only when line.text changes externally
  // (e.g. after Enter split or Backspace merge). When the user types, the
  // DOM already matches, so the check is a no-op.
  //
  // Sentinel <br>: white-space:pre-wrap collapses a single trailing \n at the
  // end of a block, making the first Shift+Enter appear invisible. Appending a
  // <br> (which doesn't affect textContent) forces the newline to render.
  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    if (el.textContent !== line.text) {
      el.textContent = line.text;
    }
    const lastChild = el.lastChild;
    if (line.text.endsWith('\n')) {
      if (lastChild?.nodeName !== 'BR') {
        el.appendChild(document.createElement('br'));
      }
    } else {
      if (lastChild?.nodeName === 'BR') {
        lastChild.remove();
      }
    }
  }, [line.text]);

  return (
    <div className={`line-row${isInvalid ? ' line-row--invalid' : ''}`}>
      <button
        className="line-toggle"
        tabIndex={-1}
        title={line.collapsed ? 'Expand entry' : 'Collapse entry'}
        onClick={onToggleCollapse}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {line.collapsed ? '▶' : '▼'}
      </button>

      {/* Wrapper handles flex sizing; contenteditable uses width:100% inside it.
          This separates the flex constraint from the browser's editing context,
          which is the reliable fix for contenteditable ignoring min-width:0. */}
      <div className={`line-text-wrapper${line.collapsed ? ' line-text-wrapper--collapsed' : ''}`}>
        <div
          ref={setRef}
          className={`line-text${line.collapsed ? ' line-text--collapsed' : ''}${isInvalid ? ' line-text--invalid' : ''}`}
          title={errorTooltip}
          contentEditable
          suppressContentEditableWarning
          spellCheck
          aria-label={`Entry ${index + 1}`}
          onInput={(e) => {
            // Strip \r only. \n characters are legitimate — they come from
            // Shift+Enter (written via state → textContent) and must be kept.
            const text = e.currentTarget.textContent.replace(/\r/g, '');
            onInput(index, text);
          }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onFocus={onFocus}
          onBlur={onBlur}
          onMouseDown={(e) => e.stopPropagation()}
        />
      </div>
    </div>
  );
});

export default Line;
