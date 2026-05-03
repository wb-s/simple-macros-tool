import { useState, useEffect, useRef, useCallback } from 'react';
import './Tutorial.css';

// ── Step definitions ──────────────────────────────────────────────────────────

function buildSteps(isMobile) {
  return [
    {
      id: 'welcome',
      title: 'Welcome to Macros',
      body: 'A quick walkthrough to get you started. You can skip at any time.',
      target: null,
    },
    {
      id: 'workspaces',
      title: 'Workspaces',
      body: 'Your workspaces live here. Each workspace organizes a type of tracking — like Meals or Workouts.',
      target: '[data-tutorial="workspace-list"]',
      placement: 'right',
      // On mobile the workspace-list fills the screen; anchor the card just
      // below the note-list instead so it's visually near the listed notes,
      // shifted down an extra 30% of card height.
      mobileAnchor: '[data-tutorial="note-list"]',
      mobileAnchorOffset: 0.4,
    },
    {
      id: 'notes',
      title: 'Notes',
      body: 'Inside each workspace are notes — one per month by default. Click a note to open it.',
      target: '[data-tutorial="note-list"]',
      // On mobile, ensure we're on the files tab (e.g. when navigating back from
      // the editor steps which leave the entries tab active).
      navigate: 'files-tab',
    },
    {
      id: 'meal-entry',
      title: 'Sample Meal Entry',
      body: 'We added a sample meal entry to your Meals note. The app parses meal data from plain text automatically.',
      target: '[data-tutorial="editor"]',
      navigate: 'meals',
    },
    {
      id: 'workout-entry',
      title: 'Sample Workout Entry',
      body: 'Same idea for workouts. Sets, reps, and weight are extracted automatically — no forms needed.',
      target: '[data-tutorial="editor"]',
      navigate: 'workouts',
    },
    {
      id: 'editor-write',
      title: 'Write Freely',
      body: 'Just type what you ate or what you did. The app figures out the structure.',
      target: '[data-tutorial="editor"]',
    },
    {
      id: 'editor-create',
      title: 'Creating Entries',
      body: isMobile
        ? 'Double-tap Enter to save an entry and start a new one (Shift+Enter on desktop).'
        : 'Press Shift+Enter to save an entry and start a new one. On mobile, double-tap Enter.',
      target: '[data-tutorial="editor"]',
      // On mobile, going Back from the chat step leaves the AI tab active.
      // navigateBack switches back to the entries tab so the editor is visible.
      navigateBack: 'workouts',
    },
    {
      id: 'chat',
      title: 'Ask Your Data',
      body: 'Use the agent to ask questions about your history — macros, trends, totals, weekly summaries, anything.',
      target: '[data-tutorial="chat-panel"]',
      placement: 'left',
      // On mobile the chat panel is on the ai tab — navigate there first.
      navigate: 'chat',
      // Anchor card just below the chat header bar on mobile, shifted down 30%.
      mobileAnchor: '[data-tutorial="chat-header"]',
      mobileAnchorOffset: 1.05,
    },
    {
      id: 'model-selector',
      title: 'AI Provider',
      body: 'Click the gear icon to choose your assistant model or use provide own API key.',
      navigate: 'chat-settings',
      targets: ['[data-tutorial="chat-settings-btn"]', '[data-tutorial="chat-settings-dropdown"]'],
    },
    ...(isMobile ? [{
      id: 'mobile-nav',
      title: 'Navigating the App',
      body: 'Use the bar at the bottom of the screen to switch between your files, entries, and the assistant.',
      target: '[data-tutorial="mobile-tab-bar"]',
      navigate: 'files-tab',
    }] : []),
    {
      id: 'general-hint',
      title: 'Special hint!',
      body: 'This is also a general notes taking app. Try adding additional workspaces and notes and querying your data and have fun!',
      target: isMobile ? '[data-tutorial="workspace-list"]' : null,
      navigate: 'hint-card',
      navigateBack: isMobile ? undefined : 'chat-settings',
      mobileAnchor: '[data-tutorial="workspace-list"]',
      mobileAnchorOffset: 0.5,
    },
  ];
}

// ── Spotlight helpers ─────────────────────────────────────────────────────────

const PADDING = 8; // px of breathing room around the spotlit element

function getSpotlightRect(target) {
  if (!target) return null;
  const el = document.querySelector(target);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return {
    top: r.top - PADDING,
    left: r.left - PADDING,
    width: r.width + PADDING * 2,
    height: r.height + PADDING * 2,
    bottom: r.bottom + PADDING,
    right: r.right + PADDING,
  };
}

function getUnionRect(selectors) {
  const rects = selectors
    .map((s) => document.querySelector(s)?.getBoundingClientRect())
    .filter(Boolean);
  if (rects.length === 0) return null;
  const top    = Math.min(...rects.map((r) => r.top))    - PADDING;
  const left   = Math.min(...rects.map((r) => r.left))   - PADDING;
  const bottom = Math.max(...rects.map((r) => r.bottom)) + PADDING;
  const right  = Math.max(...rects.map((r) => r.right))  + PADDING;
  return { top, left, bottom, right, width: right - left, height: bottom - top };
}

// ── Poll for an element to appear after navigation ────────────────────────────

function waitForElement(selector, timeoutMs = 2000) {
  return new Promise((resolve) => {
    const el = document.querySelector(selector);
    if (el) { resolve(el); return; }
    const interval = setInterval(() => {
      const found = document.querySelector(selector);
      if (found) { clearInterval(interval); resolve(found); }
    }, 50);
    setTimeout(() => { clearInterval(interval); resolve(null); }, timeoutMs);
  });
}

// ── Tutorial component ────────────────────────────────────────────────────────

export default function Tutorial({
  onSelectFile,
  onboardingData,
  onComplete,
  isMobile,
}) {
  const steps = buildSteps(isMobile);
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState(null);
  // Tracks which stepIndex the current rect belongs to. When stepIndex changes,
  // rectForStep lags behind — cardReady becomes false immediately on the first
  // render after a step change, hiding the card without clearing the spotlight.
  const [rectForStep, setRectForStep] = useState(-1);
  const stepIndexRef = useRef(stepIndex);
  stepIndexRef.current = stepIndex;
  const cardRef = useRef(null);

  const step = steps[stepIndex];
  const isLast = stepIndex === steps.length - 1;

  // ── Navigation helper ─────────────────────────────────────────────────────

  const navigateTo = useCallback(async (which) => {
    if (which === 'files-tab') {
      // Navigate back to the files/workspaces panel on mobile.
      document.querySelector('[data-tutorial="mobile-files-tab"]')?.click();
      await waitForElement('[data-tutorial="workspace-list"]');
      return;
    }

    if (which === 'chat') {
      // Close the settings dropdown if it was left open (e.g. going back from step 9).
      if (document.querySelector('[data-tutorial="chat-settings-dropdown"]')) {
        document.querySelector('[data-tutorial="chat-settings-btn"]')?.click();
      }
      // On mobile, switch to the ai tab so the chat panel becomes visible.
      // On desktop this is a no-op (mobile-ai-tab doesn't exist, chat always visible).
      document.querySelector('[data-tutorial="mobile-ai-tab"]')?.click();
      await waitForElement('[data-tutorial="chat-panel"]');
      return;
    }

    if (which === 'chat-settings') {
      // On mobile, ensure the ai tab is active first.
      document.querySelector('[data-tutorial="mobile-ai-tab"]')?.click();
      await waitForElement('[data-tutorial="chat-panel"]');
      // Open the settings dropdown if it isn't already open
      const alreadyOpen = !!document.querySelector('[data-tutorial="chat-settings-dropdown"]');
      if (!alreadyOpen) {
        document.querySelector('[data-tutorial="chat-settings-btn"]')?.click();
      }
      await waitForElement('[data-tutorial="chat-settings-dropdown"]');
      return;
    }

    if (which === 'hint-card') {
      // Close the settings dropdown if it was left open from the model-selector step.
      if (document.querySelector('[data-tutorial="chat-settings-dropdown"]')) {
        document.querySelector('[data-tutorial="chat-settings-btn"]')?.click();
      }
      // On mobile, switch to the files tab so the workspace list is visible.
      document.querySelector('[data-tutorial="mobile-files-tab"]')?.click();
      await waitForElement('[data-tutorial="workspace-list"]');
      return;
    }

    if (!onboardingData) return;
    const wsId = which === 'meals'
      ? onboardingData.meals_workspace_id
      : onboardingData.workouts_workspace_id;
    const noteId = which === 'meals'
      ? onboardingData.meals_note_id
      : onboardingData.workouts_note_id;
    await onSelectFile(noteId, wsId);
    // On mobile, switch to the entries tab so the editor becomes visible.
    // (onSelectFile comes from App directly and bypasses MobileShell's tab switch.)
    document.querySelector('[data-tutorial="mobile-entries-tab"]')?.click();
    // Wait for editor to re-render with the loaded note
    await waitForElement('[data-tutorial="editor"]');
  }, [onboardingData, onSelectFile]);

  // ── Compute spotlight rect ────────────────────────────────────────────────

  // Builds the rect for a given step and, for editor steps, attaches a stable
  // anchorTop (editor-header bottom) so cardStyle() doesn't need to re-query
  // the DOM on every render — preventing card jiggle when note content swaps.
  function buildRectForStep(s) {
    const r = s.targets
      ? getUnionRect(s.targets)
      : (s.target ? getSpotlightRect(s.target) : null);
    if (r && s.target === '[data-tutorial="editor"]') {
      const headerEl = document.querySelector('.editor-header');
      r.anchorTop = headerEl ? headerEl.getBoundingClientRect().bottom + 16 : r.top + 60;
    }
    return r;
  }

  const measureRect = useCallback(() => {
    // Update rect and rectForStep together so they're always in sync.
    // Using stepIndexRef avoids stale closure without adding stepIndex to deps
    // (which would re-register the resize listener on every step change).
    const newRect = buildRectForStep(step);
    setRect(newRect);
    setRectForStep(stepIndexRef.current);
  }, [step.target, step.targets]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled = false;

    async function setup() {
      // Steps with no spotlight: clear rect immediately so the old spotlight
      // doesn't linger (e.g. going backwards to the welcome step).
      if (!step.target && !step.targets) {
        setRect(null);
        setRectForStep(stepIndexRef.current);
        return;
      }
      // Step was pre-navigated by handleNext — rect and rectForStep are already
      // set for this step in one atomic batch. Skip navigation and measurement.
      if (rectForStep === stepIndexRef.current) return;
      // Steps with a spotlight: leave rect at the previous step's value while
      // navigating — the old spotlight stays visible with no flash.
      if (step.navigate) {
        await navigateTo(step.navigate);
      }
      if (!cancelled) {
        // Small delay so the editor finishes rendering after navigation
        await new Promise((r) => setTimeout(r, 80));
        if (!cancelled) measureRect();
      }
    }

    setup();
    return () => { cancelled = true; };
  }, [stepIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  // Recompute on window resize
  useEffect(() => {
    window.addEventListener('resize', measureRect);
    return () => window.removeEventListener('resize', measureRect);
  }, [measureRect]);

  // ── Card position ─────────────────────────────────────────────────────────

  function cardStyle() {
    // No-target steps always center. Guard here too so that if a stale rect from
    // the previous step is still set (one-frame window before setup() clears it),
    // we don't accidentally position the card using that old value.
    if (!rect || (!step.target && !step.targets)) {
      return { position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)' };
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardH = cardRef.current?.offsetHeight ?? 160;
    const cardW = cardRef.current?.offsetWidth ?? 300;
    // On mobile a fixed tab bar sits at the bottom — subtract it so the card
    // never gets clamped into or behind the tab bar.
    const tabBarH = document.querySelector('.mobile-tab-bar')?.offsetHeight ?? 0;
    const safeVh = vh - tabBarH;

    // Mobile anchor override: some steps specify a mobileAnchor selector to
    // position the card below a specific element rather than the spotlight rect.
    // mobileAnchorOffset (fraction of cardH) shifts the card further down.
    if (isMobile && step.mobileAnchor) {
      const anchorEl = document.querySelector(step.mobileAnchor);
      if (anchorEl) {
        const aRect = anchorEl.getBoundingClientRect();
        const extra = step.mobileAnchorOffset ? cardH * step.mobileAnchorOffset : 0;
        const top = Math.max(12, Math.min(aRect.bottom + 12 + extra, safeVh - cardH - 12));
        return { position: 'fixed', top, left: '50%', transform: 'translateX(-50%)' };
      }
    }

    // Steps that target a full-height panel (editor).
    // On mobile: use a pure viewport-relative position (safeVh * 0.3) so all
    // four editor cards land in exactly the same spot regardless of when the
    // measurement was taken or whether the browser chrome is shown/hidden.
    // On desktop: use the frozen anchorTop from measurement time + 30% shift.
    if (step.target === '[data-tutorial="editor"]') {
      const top = isMobile
        ? Math.max(12, Math.min(Math.round(safeVh * 0.3) + Math.round(cardH * 0.1), safeVh - cardH - 12))
        : Math.max(12, Math.min((rect.anchorTop ?? (rect.top + 60)) + cardH * 0.3, safeVh - cardH - 12));
      return {
        position: 'fixed',
        top,
        left: '50%',
        transform: 'translateX(-50%)',
      };
    }

    // Steps that should appear to the right of the spotlight
    if (step.placement === 'right') {
      const spaceRight = vw - rect.right;
      if (spaceRight >= cardW + 16) {
        const top = Math.max(12, Math.min(rect.top, safeVh - cardH - 12));
        return { position: 'fixed', top, left: rect.right + 12 };
      }
    }

    // Steps that should appear to the left of the spotlight
    if (step.placement === 'left') {
      const spaceLeft = rect.left;
      if (spaceLeft >= cardW + 16) {
        const top = Math.max(12, Math.min(rect.top, safeVh - cardH - 12));
        return { position: 'fixed', top, left: rect.left - cardW - 12 };
      }
    }

    // Default: prefer below the spotlight; fall back to above; always clamp
    const spaceBelow = safeVh - rect.bottom;
    const spaceAbove = rect.top;

    let top, left;

    if (spaceBelow >= cardH + 16) {
      top = rect.bottom + 12;
    } else if (spaceAbove >= cardH + 16) {
      top = rect.top - cardH - 12;
    } else {
      // Neither fits cleanly — prefer below and let clamping bring it on-screen
      top = rect.bottom + 12;
    }

    // Always clamp vertically so the card stays within the safe viewport area
    top = Math.max(12, Math.min(top, safeVh - cardH - 12));

    // Horizontally align with the spotlight, clamped to viewport
    left = rect.left;
    left = Math.max(12, Math.min(left, vw - cardW - 12));

    return { position: 'fixed', top, left };
  }

  // ── Step navigation ───────────────────────────────────────────────────────

  function handleComplete() {
    // Close the chat settings dropdown if the tutorial opened it
    if (document.querySelector('[data-tutorial="chat-settings-dropdown"]')) {
      document.querySelector('[data-tutorial="chat-settings-btn"]')?.click();
    }
    onComplete();
  }

  function handleNext() {
    if (isLast) {
      handleComplete();
      return;
    }

    const nextIndex = stepIndex + 1;
    const nextStep = steps[nextIndex];

    if (nextStep.navigate) {
      // Pre-navigate: keep the current card and spotlight fully visible while
      // the note loads. Once navigation + measurement are done, update
      // stepIndex, rect, and rectForStep in one React batch so the new card
      // and spotlight appear simultaneously with no intermediate gap.
      navigateTo(nextStep.navigate).then(async () => {
        await new Promise((r) => setTimeout(r, 80));
        const newRect = buildRectForStep(nextStep);
        setRect(newRect);
        setRectForStep(nextIndex);
        setStepIndex(nextIndex);
      });
    } else {
      setStepIndex(nextIndex);
    }
  }

  function handleBack() {
    if (stepIndex === 0) return;
    const prevIndex = stepIndex - 1;
    const prevStep = steps[prevIndex];

    if (prevStep.navigateBack) {
      // Mirror handleNext pre-navigation: keep current card+spotlight visible
      // while navigating, then atomically switch everything at once.
      navigateTo(prevStep.navigateBack).then(async () => {
        await new Promise((r) => setTimeout(r, 80));
        const newRect = buildRectForStep(prevStep);
        setRect(newRect);
        setRectForStep(prevIndex);
        setStepIndex(prevIndex);
      });
    } else {
      setStepIndex(prevIndex);
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="tut-root">
      {/* Four-div spotlight overlay */}
      {rect ? (
        <>
          {/* top */}
          <div className="tut-overlay" style={{ top: 0, left: 0, right: 0, height: Math.max(0, rect.top) }} />
          {/* bottom */}
          <div className="tut-overlay" style={{ top: rect.bottom, left: 0, right: 0, bottom: 0 }} />
          {/* left */}
          <div className="tut-overlay" style={{ top: rect.top, left: 0, width: Math.max(0, rect.left), height: rect.height }} />
          {/* right */}
          <div className="tut-overlay" style={{ top: rect.top, left: rect.right, right: 0, height: rect.height }} />
          {/* spotlight border */}
          <div
            className="tut-spotlight-border"
            style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}
          />
        </>
      ) : (
        /* Full overlay when no spotlight */
        <div className="tut-overlay tut-overlay--full" />
      )}

      {/* Card — hidden until rect belongs to the current step.
           No-target steps (welcome) are always ready since they show centered. */}
      {(rectForStep === stepIndex || (!step.target && !step.targets)) && (
      <div className="tut-card" style={cardStyle()} ref={cardRef}>
        <div className="tut-card-header">
          <span className="tut-step-count">{stepIndex + 1} / {steps.length}</span>
          <button className="tut-skip-btn" onClick={handleComplete}>Skip</button>
        </div>
        <h3 className="tut-title">{step.title}</h3>
        <p className="tut-body">{step.body}</p>
        <div className="tut-actions">
          {stepIndex > 0 && (
            <button className="tut-btn tut-btn--back" onClick={handleBack}>Back</button>
          )}
          <button className="tut-btn tut-btn--next" onClick={handleNext}>
            {isLast ? 'Done' : 'Next'}
          </button>
        </div>
      </div>
      )}
    </div>
  );
}
