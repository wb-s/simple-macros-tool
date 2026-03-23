import { useState, useRef, useCallback } from 'react';
import LeftPanel from './LeftPanel.jsx';
import Editor from './Editor.jsx';
import ChatPanel from './ChatPanel.jsx';
import SettingsPanel from './SettingsPanel.jsx';
import './MobileShell.css';

const TABS = ['files', 'entries', 'ai', 'settings'];

const TAB_BAR = [
  { id: 'files',    icon: '≡', label: 'Files'    },
  { id: 'entries',  icon: '▤', label: 'Entries'  },
  { id: 'ai',       icon: '✦', label: 'AI'       },
  { id: 'settings', icon: '⚙', label: 'Settings' },
];

export default function MobileShell({
  panelTitle, onRenamePanelTitle,
  workspaces, activeFileId, activeWorkspaceId,
  onCreateWorkspace, onCreateFile, onSelectFile,
  onRenameWorkspace, onRenameFile,
  onDeleteWorkspace, onDeleteFile, onToggleWorkspace,
  activeFile, onSave, onShareChange, onRename, validationSpec,
  user, onSignOut,
}) {
  const [activeTab, setActiveTab] = useState('files');
  const touchStartRef = useRef(null);

  // Auto-navigate to entries panel when a file is selected
  const handleSelectFile = useCallback((fileId, workspaceId) => {
    onSelectFile(fileId, workspaceId);
    setActiveTab('entries');
  }, [onSelectFile]);

  const handleTouchStart = (e) => {
    const isEditable = e.target.contentEditable === 'true';
    const tag = e.target.tagName.toLowerCase();
    const isInteractive = ['input', 'textarea', 'button', 'select'].includes(tag) || isEditable;
    if (isInteractive) {
      touchStartRef.current = null;
      return;
    }
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleTouchEnd = (e) => {
    if (!touchStartRef.current) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    // Require 80px horizontal movement, and more horizontal than vertical
    if (Math.abs(dx) < 80 || Math.abs(dx) < Math.abs(dy)) return;

    const currentIndex = TABS.indexOf(activeTab);
    if (dx < 0 && currentIndex < TABS.length - 1) {
      setActiveTab(TABS[currentIndex + 1]);
    } else if (dx > 0 && currentIndex > 0) {
      setActiveTab(TABS[currentIndex - 1]);
    }
  };

  return (
    <div className="mobile-shell">
      <div
        className="mobile-content"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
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
          />
        )}
        {activeTab === 'entries' && (
          <Editor
            key={activeFileId}
            file={activeFile}
            onSave={onSave}
            onShareChange={onShareChange}
            onRename={onRename}
            validationSpec={validationSpec}
            isMobile
          />
        )}
        {activeTab === 'ai' && <ChatPanel />}
        {activeTab === 'settings' && (
          <SettingsPanel user={user} onSignOut={onSignOut} />
        )}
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
