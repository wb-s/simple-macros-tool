import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import LeftPanel from '../components/LeftPanel.jsx';

// Minimal stub props — overridden per test as needed
function makeProps(overrides = {}) {
  return {
    panelTitle: 'Workspaces',
    onRenamePanelTitle: vi.fn(),
    workspaces: [],
    activeFileId: null,
    activeWorkspaceId: null,
    onCreateWorkspace: vi.fn(),
    onCreateFile: vi.fn(),
    onSelectFile: vi.fn(),
    onRenameWorkspace: vi.fn(),
    onRenameFile: vi.fn(),
    onDeleteWorkspace: vi.fn(),
    onDeleteFile: vi.fn(),
    onToggleWorkspace: vi.fn(),
    ...overrides,
  };
}

const wsA = {
  id: 'ws-1',
  name: 'Alpha',
  expanded: true,
  files: [{ id: 'f-1', name: 'Note 1', lines: [] }],
};
const wsB = {
  id: 'ws-2',
  name: 'Beta',
  expanded: false,
  files: [{ id: 'f-2', name: 'Hidden Note', lines: [] }],
};

describe('LeftPanel', () => {
  // ── Panel header ──────────────────────────────────────────────────────────

  it('renders the panel title', () => {
    render(<LeftPanel {...makeProps()} />);
    expect(screen.getByText('Workspaces')).toBeInTheDocument();
  });

  it('calls onCreateWorkspace when + button in header is clicked', async () => {
    const user = userEvent.setup();
    const onCreateWorkspace = vi.fn();
    render(<LeftPanel {...makeProps({ onCreateWorkspace })} />);
    await user.click(screen.getByTitle('New Workspace'));
    expect(onCreateWorkspace).toHaveBeenCalledTimes(1);
  });

  // ── Empty state ───────────────────────────────────────────────────────────

  it('shows empty hint when there are no workspaces', () => {
    render(<LeftPanel {...makeProps()} />);
    expect(screen.getByText(/no workspaces yet/i)).toBeInTheDocument();
  });

  it('does not show empty hint when workspaces exist', () => {
    render(<LeftPanel {...makeProps({ workspaces: [wsA] })} />);
    expect(screen.queryByText(/no workspaces yet/i)).not.toBeInTheDocument();
  });

  // ── Workspace rendering ───────────────────────────────────────────────────

  it('renders workspace names', () => {
    render(<LeftPanel {...makeProps({ workspaces: [wsA, wsB] })} />);
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('Beta')).toBeInTheDocument();
  });

  it('shows expanded arrow for expanded workspace', () => {
    render(<LeftPanel {...makeProps({ workspaces: [wsA] })} />);
    expect(screen.getByText('▾')).toBeInTheDocument();
  });

  it('shows collapsed arrow for collapsed workspace', () => {
    render(<LeftPanel {...makeProps({ workspaces: [wsB] })} />);
    expect(screen.getByText('▸')).toBeInTheDocument();
  });

  it('calls onToggleWorkspace when a workspace row is clicked', async () => {
    const user = userEvent.setup();
    const onToggleWorkspace = vi.fn();
    render(<LeftPanel {...makeProps({ workspaces: [wsA], onToggleWorkspace })} />);
    // Click the workspace row (the arrow toggle area)
    await user.click(screen.getByText('▾'));
    expect(onToggleWorkspace).toHaveBeenCalledWith('ws-1');
  });

  // ── File list ────────────────────────────────────────────────────────────

  it('shows files for an expanded workspace', () => {
    render(<LeftPanel {...makeProps({ workspaces: [wsA] })} />);
    expect(screen.getByText('Note 1')).toBeInTheDocument();
  });

  it('does NOT show files for a collapsed workspace', () => {
    render(<LeftPanel {...makeProps({ workspaces: [wsB] })} />);
    expect(screen.queryByText('Hidden Note')).not.toBeInTheDocument();
  });

  it('shows "No files" hint in expanded workspace with no files', () => {
    const emptyWs = { id: 'ws-3', name: 'Empty', expanded: true, files: [] };
    render(<LeftPanel {...makeProps({ workspaces: [emptyWs] })} />);
    expect(screen.getByText('No files')).toBeInTheDocument();
  });

  it('calls onSelectFile when a file is clicked', async () => {
    const user = userEvent.setup();
    const onSelectFile = vi.fn();
    render(<LeftPanel {...makeProps({ workspaces: [wsA], onSelectFile })} />);
    await user.click(screen.getByText('Note 1'));
    expect(onSelectFile).toHaveBeenCalledWith('f-1', 'ws-1');
  });

  // ── Active state ─────────────────────────────────────────────────────────

  it('marks the active file row', () => {
    render(<LeftPanel {...makeProps({ workspaces: [wsA], activeFileId: 'f-1' })} />);
    // The active file row has class file-row--active
    const fileRow = screen.getByText('Note 1').closest('.file-row');
    expect(fileRow).toHaveClass('file-row--active');
  });

  it('does not mark an inactive file row as active', () => {
    render(<LeftPanel {...makeProps({ workspaces: [wsA], activeFileId: null })} />);
    const fileRow = screen.getByText('Note 1').closest('.file-row');
    expect(fileRow).not.toHaveClass('file-row--active');
  });
});
