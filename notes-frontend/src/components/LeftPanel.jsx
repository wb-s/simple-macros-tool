import { useState } from 'react';
import InlineEdit from './InlineEdit.jsx';
import './LeftPanel.css';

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
}) {
  const [emailExpanded, setEmailExpanded] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [deleting, setDeleting] = useState(false);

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

  return (
    <div className="left-panel">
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

      <div className="workspace-list">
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
        <div className="left-panel-footer">
          {confirmingDelete ? (
            <div className="footer-confirm-delete">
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
          ) : (
            <>
              <button
                className="footer-email"
                title={userEmail}
                onClick={() => setEmailExpanded((v) => !v)}
              >
                {userEmail}
              </button>
              {emailExpanded && (
                <button
                  className="footer-delete-btn"
                  onClick={() => setConfirmingDelete(true)}
                  title="Delete account"
                >
                  Delete account
                </button>
              )}
              <button className="footer-signout-btn" onClick={onSignOut} title="Sign out">
                Sign out
              </button>
            </>
          )}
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
        <div className="file-list">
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

  return (
    <div
      className={`file-row${isActive ? ' file-row--active' : ''}`}
      onClick={onSelect}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <span className="file-icon">◦</span>
      <InlineEdit
        value={file.name}
        onCommit={onRename}
        trigger="dblclick"
        className="file-name"
      />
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
