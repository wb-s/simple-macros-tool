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
  const [activeTab, setActiveTab] = useState(
    () => localStorage.getItem('mobileActiveTab') || 'files'
  );

  const handleTabChange = useCallback((tab) => {
    setActiveTab(tab);
    localStorage.setItem('mobileActiveTab', tab);
  }, []);

  // Auto-navigate to entries panel when a file is selected
  const handleSelectFile = useCallback((fileId, workspaceId) => {
    onSelectFile(fileId, workspaceId);
    handleTabChange('entries');
  }, [onSelectFile, handleTabChange]);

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

      <nav className="mobile-tab-bar" data-tutorial="mobile-tab-bar">
        {TAB_BAR.map((tab) => (
          <button
            key={tab.id}
            className={`mobile-tab-btn${activeTab === tab.id ? ' mobile-tab-btn--active' : ''}`}
            data-tutorial={
              tab.id === 'files' ? 'mobile-files-tab' :
              tab.id === 'entries' ? 'mobile-entries-tab' :
              tab.id === 'ai' ? 'mobile-ai-tab' : undefined
            }
            onClick={() => handleTabChange(tab.id)}
          >
            <span className="mobile-tab-icon">{tab.icon}</span>
            <span className="mobile-tab-label">{tab.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
