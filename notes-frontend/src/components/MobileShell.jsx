import { useState, useCallback } from 'react';
import LeftPanel from './LeftPanel.jsx';
import Editor from './Editor.jsx';
import ChatPanel from './ChatPanel.jsx';
import './MobileShell.css';

const TABS = ['files', 'entries', 'ai'];

const TAB_BAR = [
  { id: 'files',   icon: '≡', label: 'Files'   },
  { id: 'entries', icon: '▤', label: 'Entries' },
  { id: 'ai',      icon: '✦', label: 'Agent'   },
];

export default function MobileShell({
  panelTitle, onRenamePanelTitle,
  workspaces, activeFileId, activeWorkspaceId,
  onCreateWorkspace, onCreateFile, onSelectFile,
  onRenameWorkspace, onRenameFile,
  onDeleteWorkspace, onDeleteFile, onToggleWorkspace,
  activeFile, onSave, onShareChange, onRename, validationSpec,
  user, onSignOut, onDeleteAccount, onChangePassword, onExportData, fileLoading,
}) {
  const [activeTab, setActiveTab] = useState('files');

  // Auto-navigate to entries panel when a file is selected.
  // Awaits the data load before switching tabs so the user never sees a blank
  // entries panel — the file row highlights immediately as tap feedback, then
  // the tab switches once content is ready.
  const handleSelectFile = useCallback(async (fileId, workspaceId) => {
    await onSelectFile(fileId, workspaceId);
    setActiveTab('entries');
  }, [onSelectFile]);

  return (
    <div className="mobile-shell">
      <div className="mobile-content">
        {activeTab === 'files' && (
          <LeftPanel
            panelTitle={panelTitle}
            onRenamePanelTitle={onRenamePanelTitle}
            workspaces={workspaces}
            activeFileId={activeFileId}
            activeWorkspaceId={activeWorkspaceId}
            onCreateWorkspace={onCreateWorkspace}
            onCreateFile={onCreateFile}
            onSelectFile={handleSelectFile}
            onRenameWorkspace={onRenameWorkspace}
            onRenameFile={onRenameFile}
            onDeleteWorkspace={onDeleteWorkspace}
            onDeleteFile={onDeleteFile}
            onToggleWorkspace={onToggleWorkspace}
            userEmail={user.email}
            onSignOut={onSignOut}
            onDeleteAccount={onDeleteAccount}
            onChangePassword={onChangePassword}
            onExportData={onExportData}
          />
        )}
        {activeTab === 'entries' && (
          <Editor
            key={activeFileId}
            file={activeFile}
            fileLoading={fileLoading}
            onSave={onSave}
            onShareChange={onShareChange}
            onRename={onRename}
            validationSpec={validationSpec}
            isMobile
          />
        )}
        {activeTab === 'ai' && <ChatPanel />}
      </div>

      <nav className="mobile-tab-bar">
        {TAB_BAR.map((tab) => (
          <button
            key={tab.id}
            className={`mobile-tab-btn${activeTab === tab.id ? ' mobile-tab-btn--active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            <span className="mobile-tab-icon">{tab.icon}</span>
            <span className="mobile-tab-label">{tab.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
