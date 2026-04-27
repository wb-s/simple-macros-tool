import { useState, useEffect, useRef } from 'react';
import InlineEdit from './InlineEdit.jsx';
import './LeftPanel.css';

const PASSWORD_RULES = [
  { id: 'length',  label: 'At least 8 characters',  test: (p) => p.length >= 8 },
  { id: 'upper',   label: 'One uppercase letter',    test: (p) => /[A-Z]/.test(p) },
  { id: 'lower',   label: 'One lowercase letter',    test: (p) => /[a-z]/.test(p) },
  { id: 'number',  label: 'One number',              test: (p) => /[0-9]/.test(p) },
  { id: 'special', label: 'One special character',   test: (p) => /[^A-Za-z0-9]/.test(p) },
];

function validatePassword(p) {
  return PASSWORD_RULES.every((r) => r.test(p));
}

export default function LeftPanel({
  panelTitle,
  onRenamePanelTitle,
  workspaces,
  activeFileId,
  activeWorkspaceId,
  onCreateWorkspace,
  onCreateFile,
  onSelectFile,
  onRenameWorkspace,
  onRenameFile,
  onDeleteWorkspace,
  onDeleteFile,
  onToggleWorkspace,
  userEmail,
  onSignOut,
  onDeleteAccount,
  onChangePassword,
  onExportData,
  style,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(null);
  const [changingPassword, setChangingPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordDone, setPasswordDone] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return;
    function handleClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
        setChangingPassword(false);
        setNewPassword('');
        setPasswordError('');
        setPasswordDone(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [menuOpen]);

  async function handleExport() {
    setExporting(true);
    setExportError(null);
    try {
      const blob = await onExportData();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `macros-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError('Export failed. Please try again.');
    } finally {
      setExporting(false);
    }
  }

  async function handleDeleteAccount() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDeleteAccount();
    } catch (err) {
      setDeleteError('Failed to delete account. Please try again.');
      setDeleting(false);
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setPasswordError('');
    if (!validatePassword(newPassword)) {
      setPasswordError('Password does not meet the requirements.');
      return;
    }
    setPasswordSaving(true);
    try {
      await onChangePassword(newPassword);
      setPasswordDone(true);
      setNewPassword('');
    } catch (err) {
      setPasswordError(err.message ?? 'Could not update password.');
    } finally {
      setPasswordSaving(false);
    }
  }

  return (
    <div className="left-panel" style={style}>
      <div className="left-panel-header">
        <InlineEdit
          value={panelTitle}
          onCommit={onRenamePanelTitle}
          trigger="click"
          className="left-panel-title"
          inputClassName="left-panel-title-input"
        />
        <button className="icon-btn" onClick={onCreateWorkspace} title="New Workspace">
          +
        </button>
      </div>

      <div className="workspace-list" data-tutorial="workspace-list">
        {workspaces.length === 0 && (
          <div className="empty-hint">
            No workspaces yet.
            <br />
            Click + to create one.
          </div>
        )}

        {workspaces.map((ws) => (
          <WorkspaceItem
            key={ws.id}
            workspace={ws}
            activeFileId={activeFileId}
            isActiveWorkspace={activeWorkspaceId === ws.id}
            onToggle={() => onToggleWorkspace(ws.id)}
            onRename={(name) => onRenameWorkspace(ws.id, name)}
            onDelete={() => onDeleteWorkspace(ws.id)}
            onCreateFile={() => onCreateFile(ws.id)}
            onSelectFile={(fileId) => onSelectFile(fileId, ws.id)}
            onRenameFile={onRenameFile}
            onDeleteFile={onDeleteFile}
          />
        ))}
      </div>

      {userEmail && (
        <div className="left-panel-footer" ref={menuRef}>
          {menuOpen && (
            <div className="footer-menu">
              {confirmingDelete ? (
                <div className="footer-menu-confirm">
                  <span className="footer-confirm-label">Delete account and all data?</span>
                  {deleteError && <span className="footer-confirm-error">{deleteError}</span>}
                  <div className="footer-confirm-actions">
                    <button
                      className="footer-confirm-btn footer-confirm-btn--cancel"
                      onClick={() => { setConfirmingDelete(false); setDeleteError(null); }}
                      disabled={deleting}
                    >
                      Cancel
                    </button>
                    <button
                      className="footer-confirm-btn footer-confirm-btn--delete"
                      onClick={handleDeleteAccount}
                      disabled={deleting}
                    >
                      {deleting ? 'Deleting…' : 'Delete'}
                    </button>
                  </div>
                </div>
              ) : changingPassword ? (
                <div className="footer-menu-password">
                  {passwordDone ? (
                    <>
                      <span className="footer-password-success">Password updated.</span>
                      <button
                        className="footer-menu-item"
                        onClick={() => { setChangingPassword(false); setPasswordDone(false); setMenuOpen(false); }}
                      >
                        Done
                      </button>
                    </>
                  ) : (
                    <form onSubmit={handleChangePassword}>
                      <input
                        className="footer-password-input"
                        type="password"
                        placeholder="New password"
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                      />
                      {newPassword.length > 0 && (
                        <ul className="footer-password-rules">
                          {PASSWORD_RULES.map((rule) => (
                            <li
                              key={rule.id}
                              className={`footer-password-rule${rule.test(newPassword) ? ' footer-password-rule--met' : ''}`}
                            >
                              {rule.test(newPassword) ? '✓' : '·'} {rule.label}
                            </li>
                          ))}
                        </ul>
                      )}
                      {passwordError && <span className="footer-confirm-error">{passwordError}</span>}
                      <div className="footer-confirm-actions">
                        <button
                          type="button"
                          className="footer-confirm-btn footer-confirm-btn--cancel"
                          onClick={() => { setChangingPassword(false); setNewPassword(''); setPasswordError(''); }}
                          disabled={passwordSaving}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="footer-confirm-btn footer-confirm-btn--save"
                          disabled={passwordSaving || !newPassword.trim()}
                        >
                          {passwordSaving ? '…' : 'Save'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ) : (
                <>
                  <button
                    className="footer-menu-item"
                    onClick={() => window.open('/feedback', '_blank')}
                  >
                    Feedback
                  </button>
                  <button
                    className="footer-menu-item"
                    onClick={handleExport}
                    disabled={exporting}
                  >
                    {exporting ? 'Exporting…' : 'Export data'}
                  </button>
                  {exportError && (
                    <span className="footer-confirm-error" style={{ padding: '0 10px 4px' }}>
                      {exportError}
                    </span>
                  )}
                  <button
                    className="footer-menu-item"
                    onClick={() => setChangingPassword(true)}
                  >
                    Change password
                  </button>
                  <button
                    className="footer-menu-item footer-menu-item--danger"
                    onClick={() => setConfirmingDelete(true)}
                  >
                    Delete account
                  </button>
                  <div className="footer-menu-divider" />
                  <div className="footer-menu-legal">
                    <a href="/terms" target="_blank" rel="noopener noreferrer" className="footer-menu-legal-link">Terms of Service</a>
                    <a href="/privacy" target="_blank" rel="noopener noreferrer" className="footer-menu-legal-link">Privacy Policy</a>
                  </div>
                </>
              )}
            </div>
          )}
          <button
            className={`footer-email${menuOpen ? ' footer-email--active' : ''}`}
            title={userEmail}
            onClick={() => {
              setMenuOpen((v) => !v);
              setConfirmingDelete(false);
              setChangingPassword(false);
              setNewPassword('');
              setPasswordError('');
              setPasswordDone(false);
            }}
          >
            {userEmail}
          </button>
          <button className="footer-signout-btn" onClick={onSignOut} title="Sign out">
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

function WorkspaceItem({
  workspace,
  activeFileId,
  isActiveWorkspace,
  onToggle,
  onRename,
  onDelete,
  onCreateFile,
  onSelectFile,
  onRenameFile,
  onDeleteFile,
}) {
  const [hovered, setHovered] = useState(false);
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="workspace-item">
      <div
        className={`workspace-row${isActiveWorkspace ? ' workspace-row--active' : ''}`}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => { setHovered(false); setConfirming(false); }}
        onClick={confirming ? undefined : onToggle}
      >
        <span className="workspace-arrow">
          {workspace.expanded ? '▾' : '▸'}
        </span>
        <InlineEdit
          value={workspace.name}
          onCommit={onRename}
          trigger="dblclick"
          className="workspace-name"
        />
        {confirming ? (
          <div className="row-actions workspace-confirm">
            <span className="workspace-confirm-label">Delete?</span>
            <button
              className="confirm-btn confirm-btn--cancel"
              onClick={(e) => { e.stopPropagation(); setConfirming(false); }}
            >
              Cancel
            </button>
            <button
              className="confirm-btn confirm-btn--delete"
              onClick={(e) => { e.stopPropagation(); onDelete(); }}
            >
              Delete
            </button>
          </div>
        ) : (
          <div className="row-actions" style={{ opacity: hovered ? 1 : 0 }}>
            <button
              className="icon-btn icon-btn--sm"
              title="New File"
              onClick={(e) => { e.stopPropagation(); onCreateFile(); }}
            >
              +
            </button>
            <button
              className="icon-btn icon-btn--sm icon-btn--danger"
              title="Delete Workspace"
              onClick={(e) => { e.stopPropagation(); setConfirming(true); }}
            >
              ×
            </button>
          </div>
        )}
      </div>

      {workspace.expanded && (
        <div className="file-list" data-tutorial="note-list">
          {workspace.files.length === 0 && (
            <div className="empty-hint empty-hint--sm">No files</div>
          )}
          {workspace.files.map((file) => (
            <FileItem
              key={file.id}
              file={file}
              isActive={activeFileId === file.id}
              onSelect={() => onSelectFile(file.id)}
              onRename={(name) => onRenameFile(file.id, name)}
              onDelete={() => onDeleteFile(file.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function FileItem({ file, isActive, onSelect, onRename, onDelete }) {
  const [hovered, setHovered] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(file.name);
  const longPressRef = useRef(null);
  const isMobile = window.matchMedia('(max-width: 768px)').matches;

  function commitRename() {
    setRenaming(false);
    const trimmed = draft.trim();
    if (trimmed && trimmed !== file.name) onRename(trimmed);
    else setDraft(file.name);
  }

  function handleTouchStart() {
    longPressRef.current = setTimeout(() => {
      longPressRef.current = null;
      setDraft(file.name);
      setRenaming(true);
    }, 500);
  }

  function handleTouchEnd(e) {
    if (longPressRef.current !== null) {
      // Timer still running — this was a short tap, not a long press
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
      e.preventDefault(); // prevent iOS synthetic click from also firing onClick
      onSelect();
    }
    // If ref is null the timer already fired (long press) — do nothing
  }

  function handleTouchMove() {
    // User scrolled — cancel long press without opening the file
    if (longPressRef.current !== null) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  }

  if (isMobile && renaming) {
    return (
      <div className="file-row">
        <span className="file-icon">◦</span>
        <input
          className="file-rename-input"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitRename();
            if (e.key === 'Escape') { setRenaming(false); setDraft(file.name); }
            e.stopPropagation();
          }}
          onClick={(e) => e.stopPropagation()}
        />
      </div>
    );
  }

  return (
    <div
      className={`file-row${isActive ? ' file-row--active' : ''}`}
      onClick={onSelect}
      onTouchStart={isMobile ? handleTouchStart : undefined}
      onTouchEnd={isMobile ? handleTouchEnd : undefined}
      onTouchMove={isMobile ? handleTouchMove : undefined}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <span className="file-icon">◦</span>
      {isMobile ? (
        <span className="file-name">{file.name}</span>
      ) : (
        <InlineEdit
          value={file.name}
          onCommit={onRename}
          trigger="dblclick"
          className="file-name"
        />
      )}
      <button
        className="icon-btn icon-btn--sm icon-btn--danger"
        title="Delete File"
        style={{ opacity: hovered ? 1 : 0 }}
        onClick={(e) => { e.stopPropagation(); onDelete(); }}
      >
        ×
      </button>
    </div>
  );
}
