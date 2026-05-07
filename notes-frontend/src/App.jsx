import { useState, useEffect, useCallback, useRef } from 'react'; // useEffect used by AppShell below
import LeftPanel from './components/LeftPanel.jsx';
import Editor from './components/Editor.jsx';
import ChatPanel from './components/ChatPanel.jsx';
import MobileShell from './components/MobileShell.jsx';
import Tutorial from './components/Tutorial.jsx';
import { api, setAuthToken } from './api.js';
import { useAuth } from './auth/AuthContext.jsx';
import LandingPage from './auth/LandingPage.jsx';
import ResetPasswordPage from './auth/ResetPasswordPage.jsx';
import AgreementGate from './auth/AgreementGate.jsx';
import TermsPage from './auth/TermsPage.jsx';
import PrivacyPage from './auth/PrivacyPage.jsx';
import FeedbackPage from './auth/FeedbackPage.jsx';
import './App.css';

const makeLine = (text = '') => ({
  id: crypto.randomUUID(),
  text,
  collapsed: false,
});

export default function App() {
  const { user, session, signOut, deleteAccount, updatePassword } = useAuth();

  const [workspaces, setWorkspaces] = useState([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(null);
  const [activeFileId, setActiveFileId] = useState(null);
  const [panelTitle, setPanelTitle] = useState('Workspaces');
  const panelTitleTimerRef = useRef(null);
  // { [noteId]: { lines: Line[], clientRev: number } }
  const [noteData, setNoteData] = useState({});
  const [validationSpec, setValidationSpec] = useState(null);
  const [loading, setLoading] = useState(true);
  const [agreementAccepted, setAgreementAccepted] = useState(false);

  const [isMobile, setIsMobile] = useState(
    () => window.matchMedia('(max-width: 768px)').matches
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    const handler = (e) => setIsMobile(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Always-fresh refs so debounced callbacks avoid stale closures
  const workspacesRef = useRef(workspaces);
  workspacesRef.current = workspaces;
  const noteDataRef = useRef(noteData);
  noteDataRef.current = noteData;
  const saveTimerRef = useRef(null);

  // ── Auth token sync ───────────────────────────────────────────────────────
  // Set synchronously during render (not in useEffect) so the token is always
  // available before any child component effects fire their API calls.
  setAuthToken(session?.access_token ?? null);

  // ── Static/public routes (no auth required) ──────────────────────────────
  if (window.location.pathname === '/reset-password') {
    return <ResetPasswordPage />;
  }
  if (window.location.pathname === '/terms') {
    return <TermsPage />;
  }
  if (window.location.pathname === '/privacy') {
    return <PrivacyPage />;
  }
  if (window.location.pathname === '/feedback') {
    return <FeedbackPage />;
  }

  // ── Waiting for auth to initialize ───────────────────────────────────────
  // user === undefined means Supabase hasn't resolved the initial session yet
  if (user === undefined) {
    return null;
  }

  // ── Not logged in → show landing page ────────────────────────────────────
  if (user === null) {
    return <LandingPage />;
  }

  return (
    <AgreementGate onAccepted={() => setAgreementAccepted(true)}>
      <AppShell
        user={user}
        signOut={signOut}
        deleteAccount={deleteAccount}
        updatePassword={updatePassword}
        workspaces={workspaces}
        setWorkspaces={setWorkspaces}
        activeWorkspaceId={activeWorkspaceId}
        setActiveWorkspaceId={setActiveWorkspaceId}
        activeFileId={activeFileId}
        setActiveFileId={setActiveFileId}
        panelTitle={panelTitle}
        setPanelTitle={setPanelTitle}
        panelTitleTimerRef={panelTitleTimerRef}
        noteData={noteData}
        setNoteData={setNoteData}
        validationSpec={validationSpec}
        setValidationSpec={setValidationSpec}
        loading={loading}
        setLoading={setLoading}
        workspacesRef={workspacesRef}
        noteDataRef={noteDataRef}
        saveTimerRef={saveTimerRef}
        isMobile={isMobile}
        agreementAccepted={agreementAccepted}
      />
    </AgreementGate>
  );
}

const clamp = (val, min, max) => Math.min(Math.max(val, min), max);

function PanelDivider({ onDrag }) {
  const dragging = useRef(false);
  const startX = useRef(0);
  const [isDragging, setIsDragging] = useState(false);

  const handleMouseDown = useCallback((e) => {
    e.preventDefault();
    dragging.current = true;
    startX.current = e.clientX;
    setIsDragging(true);

    function onMouseMove(ev) {
      if (!dragging.current) return;
      const delta = ev.clientX - startX.current;
      startX.current = ev.clientX;
      onDrag(delta);
    }

    function onMouseUp() {
      dragging.current = false;
      setIsDragging(false);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    }

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }, [onDrag]);

  return (
    <div
      className={`panel-divider${isDragging ? ' panel-divider--dragging' : ''}`}
      onMouseDown={handleMouseDown}
    />
  );
}

// Separated so hooks don't violate rules-of-hooks with early returns above
function AppShell({
  user, signOut, deleteAccount, updatePassword,
  workspaces, setWorkspaces,
  activeWorkspaceId, setActiveWorkspaceId,
  activeFileId, setActiveFileId,
  panelTitle, setPanelTitle, panelTitleTimerRef,
  noteData, setNoteData,
  validationSpec, setValidationSpec,
  loading, setLoading,
  isMobile,
  workspacesRef, noteDataRef, saveTimerRef,
  agreementAccepted,
}) {
  const [leftWidth, setLeftWidth] = useState(
    () => parseInt(localStorage.getItem('leftPanelWidth') ?? '240', 10)
  );
  const [rightWidth, setRightWidth] = useState(
    () => parseInt(localStorage.getItem('rightPanelWidth') ?? '347', 10)
  );

  // Tutorial state
  const [tutorialActive, setTutorialActive] = useState(false);
  const [onboardingData, setOnboardingData] = useState(null);
  const tutorialPendingRef = useRef(false); // true when onboarding loaded but agreement not yet confirmed

  // Cross-session sync
  const [syncMessage, setSyncMessage] = useState(null);
  const syncMsgTimerRef = useRef(null);
  const activeFileIdRef = useRef(activeFileId);
  activeFileIdRef.current = activeFileId;
  const activeWorkspaceIdRef = useRef(activeWorkspaceId);
  activeWorkspaceIdRef.current = activeWorkspaceId;

  // User-scoped localStorage key so different accounts on the same browser
  // don't interfere, and so other tabs learn when the tutorial is completed.
  const tutorialDoneKey = `macros_tutorial_done_${user.id}`;

  useEffect(() => {
    localStorage.setItem('leftPanelWidth', String(leftWidth));
  }, [leftWidth]);

  useEffect(() => {
    localStorage.setItem('rightPanelWidth', String(rightWidth));
  }, [rightWidth]);

  const handleLeftDrag = useCallback((delta) => {
    setLeftWidth((w) => clamp(w + delta, 160, 400));
  }, []);

  const handleRightDrag = useCallback((delta) => {
    setRightWidth((w) => clamp(w - delta, 220, 1000));
  }, []);
  // ── Initial load ─────────────────────────────────────────────────────────
  useEffect(() => {
    async function loadAll() {
      try {
        const [wsList, settings, spec] = await Promise.all([
          api.getWorkspaces(),
          api.getSettings(),
          api.getValidationSpec(),
        ]);
        setValidationSpec(spec);
        const notesLists = await Promise.all(wsList.map((ws) => api.getNotes(ws.id)));
        setPanelTitle(settings.panel_title);
        const builtWorkspaces = wsList.map((ws, i) => ({
          id: ws.id,
          name: ws.name,
          expanded: true,
          files: notesLists[i].map((n) => ({
            id: n.id,
            name: n.name,
            isPublic: n.is_public,
            shareToken: n.share_token,
            clientRev: n.client_rev,
          })),
        }));
        setWorkspaces(builtWorkspaces);

        // Restore last active note from localStorage
        const saved = localStorage.getItem('lastActiveNote');
        if (saved) {
          const { fileId, workspaceId } = JSON.parse(saved);
          const ws = builtWorkspaces.find((w) => w.id === workspaceId);
          const file = ws?.files.find((f) => f.id === fileId);
          if (ws && file) {
            setActiveWorkspaceId(workspaceId);
            setActiveFileId(fileId);
            const entries = await api.getEntries(workspaceId, fileId);
            const lines =
              entries.length > 0
                ? entries.map((e) => ({ id: e.id, text: e.raw_text, collapsed: e.collapsed }))
                : [makeLine()];
            const wsIdx = wsList.findIndex((w) => w.id === workspaceId);
            const clientRev = wsIdx >= 0
              ? (notesLists[wsIdx].find((n) => n.id === fileId)?.client_rev ?? 1)
              : 1;
            setNoteData((prev) => ({ ...prev, [fileId]: { lines, clientRev } }));
          }
        }

        // Start tutorial for new users — skip if already completed in another tab
        console.log('[tutorial] tutorial_completed from settings:', settings.tutorial_completed);
        if (!settings.tutorial_completed && localStorage.getItem(tutorialDoneKey) !== '1') {
          try {
            console.log('[tutorial] calling onboardingSetup...');
            const ob = await api.onboardingSetup();
            console.log('[tutorial] onboardingSetup response:', ob);
            // Refresh workspaces — getSettings may have created them in parallel
            // with the initial getWorkspaces call, so they may not be in the list yet
            const refreshList = await api.getWorkspaces();
            const refreshNotes = await Promise.all(refreshList.map((ws) => api.getNotes(ws.id)));
            const refreshedWorkspaces = refreshList.map((ws, i) => ({
              id: ws.id,
              name: ws.name,
              expanded: true,
              files: refreshNotes[i].map((n) => ({
                id: n.id,
                name: n.name,
                isPublic: n.is_public,
                shareToken: n.share_token,
              })),
            }));
            setWorkspaces(refreshedWorkspaces);
            setOnboardingData(ob);
            tutorialPendingRef.current = true;
            console.log('[tutorial] onboardingData set, pending=true');
          } catch (err) {
            console.error('Onboarding setup failed:', err);
          }
        }
      } catch (err) {
        console.error('Failed to load workspaces:', err);
      } finally {
        setLoading(false);
      }
    }
    loadAll();

  }, []);

  // ── Start tutorial once onboarding is ready and agreement is confirmed ───
  useEffect(() => {
    console.log('[tutorial] trigger effect — agreementAccepted:', agreementAccepted, 'pending:', tutorialPendingRef.current, 'onboardingData:', !!onboardingData);
    if (agreementAccepted && tutorialPendingRef.current && onboardingData) {
      tutorialPendingRef.current = false;
      setTutorialActive(true);
    }
  }, [agreementAccepted, onboardingData]);

  const handleTutorialComplete = useCallback(() => {
    setTutorialActive(false);
    localStorage.setItem(tutorialDoneKey, '1');
    api.completeTutorial().catch(() => {});
  }, [tutorialDoneKey]);

  // ── Cross-tab tutorial sync ──────────────────────────────────────────────
  // The `storage` event fires in OTHER tabs when localStorage changes.
  // If another tab completes the tutorial, dismiss it here immediately.
  useEffect(() => {
    function onStorage(e) {
      if (e.key === tutorialDoneKey && e.newValue === '1') {
        setTutorialActive(false);
        tutorialPendingRef.current = false;
      }
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [tutorialDoneKey]);

  // ── Derive active file for Editor ────────────────────────────────────────
  const activeNote = workspaces
    .flatMap((ws) => ws.files ?? [])
    .find((f) => f.id === activeFileId);

  const activeWorkspace = workspaces.find((ws) =>
    ws.files?.some((f) => f.id === activeFileId)
  );

  const fileIsLoading = !!activeFileId && !noteData[activeFileId];

  const activeFile =
    activeNote && noteData[activeFileId]
      ? {
          ...activeNote,
          workspaceId: activeWorkspace?.id,
          lines: noteData[activeFileId].lines,
        }
      : null;

  // ── Panel title ──────────────────────────────────────────────────────────
  const renamePanelTitle = useCallback((title) => {
    setPanelTitle(title);
    if (panelTitleTimerRef.current) clearTimeout(panelTitleTimerRef.current);
    panelTitleTimerRef.current = setTimeout(() => {
      api.updateSettings(title).catch((err) =>
        console.error('Failed to save panel title:', err)
      );
    }, 800);
  }, []);

  // ── Workspace actions ────────────────────────────────────────────────────
  const createWorkspace = useCallback(async () => {
    try {
      const ws = await api.createWorkspace('New Workspace');
      setWorkspaces((prev) => [
        ...prev,
        { id: ws.id, name: ws.name, expanded: true, files: [] },
      ]);
      setActiveWorkspaceId(ws.id);
    } catch (err) {
      console.error('Failed to create workspace:', err);
    }
  }, []);

  const renameWorkspace = useCallback(async (id, name) => {
    try {
      await api.renameWorkspace(id, name);
      setWorkspaces((prev) =>
        prev.map((ws) => (ws.id === id ? { ...ws, name } : ws))
      );
    } catch (err) {
      console.error('Failed to rename workspace:', err);
    }
  }, []);

  const deleteWorkspace = useCallback(
    async (id) => {
      try {
        await api.deleteWorkspace(id);
        setWorkspaces((prev) => prev.filter((ws) => ws.id !== id));
        if (activeWorkspaceId === id) {
          setActiveWorkspaceId(null);
          setActiveFileId(null);
        }
      } catch (err) {
        console.error('Failed to delete workspace:', err);
      }
    },
    [activeWorkspaceId]
  );

  const toggleWorkspaceExpanded = useCallback((id) => {
    setWorkspaces((prev) =>
      prev.map((ws) => (ws.id === id ? { ...ws, expanded: !ws.expanded } : ws))
    );
  }, []);

  // ── Note (file) actions ──────────────────────────────────────────────────
  const createFile = useCallback(async (workspaceId) => {
    try {
      const note = await api.createNote(workspaceId, 'Untitled');
      const file = { id: note.id, name: note.name, isPublic: note.is_public, shareToken: note.share_token };
      setWorkspaces((prev) =>
        prev.map((ws) =>
          ws.id === workspaceId
            ? { ...ws, expanded: true, files: [file, ...ws.files] }
            : ws
        )
      );
      setNoteData((prev) => ({
        ...prev,
        [note.id]: { lines: [makeLine()], clientRev: note.client_rev },
      }));
      setActiveWorkspaceId(workspaceId);
      setActiveFileId(note.id);
    } catch (err) {
      console.error('Failed to create file:', err);
    }
  }, []);

  const renameFile = useCallback(async (fileId, name) => {
    const ws = workspacesRef.current.find((w) =>
      w.files?.some((f) => f.id === fileId)
    );
    if (!ws) return;
    try {
      await api.renameNote(ws.id, fileId, name);
      setWorkspaces((prev) =>
        prev.map((w) => ({
          ...w,
          files: w.files.map((f) => (f.id === fileId ? { ...f, name } : f)),
        }))
      );
    } catch (err) {
      console.error('Failed to rename file:', err);
    }
  }, []);

  const deleteFile = useCallback(
    async (fileId) => {
      const ws = workspacesRef.current.find((w) =>
        w.files?.some((f) => f.id === fileId)
      );
      if (!ws) return;
      try {
        await api.deleteNote(ws.id, fileId);
        setWorkspaces((prev) =>
          prev.map((w) => ({
            ...w,
            files: w.files.filter((f) => f.id !== fileId),
          }))
        );
        setNoteData((prev) => {
          const next = { ...prev };
          delete next[fileId];
          return next;
        });
        if (activeFileId === fileId) {
          setActiveFileId(null);
          localStorage.removeItem('lastActiveNote');
        }
      } catch (err) {
        console.error('Failed to delete file:', err);
      }
    },
    [activeFileId]
  );

  const selectFile = useCallback(async (fileId, workspaceId) => {
    setActiveFileId(fileId);
    setActiveWorkspaceId(workspaceId);
    localStorage.setItem('lastActiveNote', JSON.stringify({ fileId, workspaceId }));

    if (!noteDataRef.current[fileId]) {
      try {
        const entries = await api.getEntries(workspaceId, fileId);
        const lines =
          entries.length > 0
            ? entries.map((e) => ({ id: e.id, text: e.raw_text, collapsed: e.collapsed }))
            : [makeLine()];
        const fileObj = workspacesRef.current
          .find((w) => w.files?.some((f) => f.id === fileId))
          ?.files?.find((f) => f.id === fileId);
        setNoteData((prev) => ({ ...prev, [fileId]: { lines, clientRev: fileObj?.clientRev ?? 1 } }));
      } catch (err) {
        console.error('Failed to load entries:', err);
        setNoteData((prev) => ({
          ...prev,
          [fileId]: { lines: [makeLine()], clientRev: 1 },
        }));
      }
    }
  }, []);

  // ── Share state update ────────────────────────────────────────────────────
  const handleShareChange = useCallback((fileId, isPublic, shareToken) => {
    setWorkspaces((prev) =>
      prev.map((ws) => ({
        ...ws,
        files: ws.files.map((f) =>
          f.id === fileId ? { ...f, isPublic, shareToken } : f
        ),
      }))
    );
  }, []);

  // ── Cross-session sync helpers ────────────────────────────────────────────
  const showSyncMessage = useCallback((msg) => {
    setSyncMessage(msg);
    clearTimeout(syncMsgTimerRef.current);
    syncMsgTimerRef.current = setTimeout(() => setSyncMessage(null), 4000);
  }, []);

  const refreshFromServer = useCallback(async (fileId) => {
    const ws = workspacesRef.current.find((w) => w.files?.some((f) => f.id === fileId));
    if (!ws) return;
    const [entries, notes] = await Promise.all([
      api.getEntries(ws.id, fileId),
      api.getNotes(ws.id),
    ]);
    const lines =
      entries.length > 0
        ? entries.map((e) => ({ id: e.id, text: e.raw_text, collapsed: e.collapsed }))
        : [makeLine()];
    const note = notes.find((n) => n.id === fileId);
    const clientRev = note?.client_rev ?? noteDataRef.current[fileId]?.clientRev ?? 1;
    setNoteData((prev) => ({ ...prev, [fileId]: { lines, clientRev } }));
  }, []);

  // ── Autosave (debounced 800 ms) ──────────────────────────────────────────
  const saveFile = useCallback((fileId, lines) => {
    setNoteData((prev) => ({
      ...prev,
      [fileId]: { ...(prev[fileId] ?? { clientRev: 1 }), lines },
    }));

    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      const ws = workspacesRef.current.find((w) =>
        w.files?.some((f) => f.id === fileId)
      );
      if (!ws) return;
      const clientRev = noteDataRef.current[fileId]?.clientRev ?? 1;
      try {
        const result = await api.syncEntries(
          ws.id,
          fileId,
          clientRev,
          lines.map((l) => ({ id: l.id, text: l.text, collapsed: l.collapsed }))
        );
        setNoteData((prev) => ({
          ...prev,
          [fileId]: { ...prev[fileId], clientRev: result.client_rev },
        }));
      } catch (err) {
        if (err.status === 409) {
          try {
            await refreshFromServer(fileId);
            showSyncMessage('Session refreshed — another device made changes');
          } catch (refreshErr) {
            console.error('Refresh after conflict failed:', refreshErr);
          }
        } else {
          console.error('Sync failed:', err);
        }
      }
    }, 800);
  }, [refreshFromServer, showSyncMessage]);

  // ── Re-fetch on tab focus to prevent stale session overwrites ────────────
  useEffect(() => {
    async function handleVisibility() {
      if (document.visibilityState !== 'visible') return;
      const fileId = activeFileIdRef.current;
      const wsId = activeWorkspaceIdRef.current;
      if (!fileId || !wsId) return;
      const localRev = noteDataRef.current[fileId]?.clientRev;
      if (localRev === undefined) return;
      try {
        const notes = await api.getNotes(wsId);
        const note = notes.find((n) => n.id === fileId);
        if (!note || note.client_rev <= localRev) return;
        clearTimeout(saveTimerRef.current);
        await refreshFromServer(fileId);
        showSyncMessage('Session refreshed — another device made changes');
      } catch (err) {
        console.error('Focus refresh failed:', err);
      }
    }
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [refreshFromServer, showSyncMessage]);

  // ── Render ───────────────────────────────────────────────────────────────
  if (loading) {
    return null;
  }

  if (isMobile) {
    return (
      <>
        <MobileShell
          panelTitle={panelTitle}
          onRenamePanelTitle={renamePanelTitle}
          workspaces={workspaces}
          activeFileId={activeFileId}
          activeWorkspaceId={activeWorkspaceId}
          onCreateWorkspace={createWorkspace}
          onCreateFile={createFile}
          onSelectFile={selectFile}
          onRenameWorkspace={renameWorkspace}
          onRenameFile={renameFile}
          onDeleteWorkspace={deleteWorkspace}
          onDeleteFile={deleteFile}
          onToggleWorkspace={toggleWorkspaceExpanded}
          activeFile={activeFile}
          onSave={saveFile}
          onShareChange={handleShareChange}
          onRename={(name) => renameFile(activeFileId, name)}
          validationSpec={validationSpec}
          user={user}
          onSignOut={signOut}
          onDeleteAccount={deleteAccount}
          onChangePassword={updatePassword}
          onExportData={api.exportData}
          fileLoading={fileIsLoading}
        />
        {tutorialActive && (
          <Tutorial
            onSelectFile={selectFile}
            onboardingData={onboardingData}
            onComplete={handleTutorialComplete}
            isMobile={isMobile}
          />
        )}
        {syncMessage && <div className="sync-toast">{syncMessage}</div>}
      </>
    );
  }

  return (
    <>
      <div className="app">
        <LeftPanel
          panelTitle={panelTitle}
          onRenamePanelTitle={renamePanelTitle}
          workspaces={workspaces}
          activeFileId={activeFileId}
          activeWorkspaceId={activeWorkspaceId}
          onCreateWorkspace={createWorkspace}
          onCreateFile={createFile}
          onSelectFile={selectFile}
          onRenameWorkspace={renameWorkspace}
          onRenameFile={renameFile}
          onDeleteWorkspace={deleteWorkspace}
          onDeleteFile={deleteFile}
          onToggleWorkspace={toggleWorkspaceExpanded}
          userEmail={user.email}
          onSignOut={signOut}
          onDeleteAccount={deleteAccount}
          onChangePassword={updatePassword}
          onExportData={api.exportData}
          style={{ width: leftWidth, minWidth: leftWidth, maxWidth: leftWidth }}
        />
        <PanelDivider onDrag={handleLeftDrag} />
        <Editor
          key={activeFileId}
          file={activeFile}
          fileLoading={fileIsLoading}
          onSave={saveFile}
          onShareChange={handleShareChange}
          onRename={(name) => renameFile(activeFileId, name)}
          validationSpec={validationSpec}
        />
        <PanelDivider onDrag={handleRightDrag} />
        <ChatPanel style={{ width: rightWidth, minWidth: rightWidth, maxWidth: rightWidth }} />
      </div>
      {tutorialActive && (
        <Tutorial
          workspaces={workspaces}
          onSelectFile={selectFile}
          onboardingData={onboardingData}
          onComplete={handleTutorialComplete}
          isMobile={isMobile}
        />
      )}
      {syncMessage && <div className="sync-toast">{syncMessage}</div>}
    </>
  );
}
