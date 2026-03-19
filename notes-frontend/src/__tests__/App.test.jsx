import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import App from '../App.jsx';

const STORAGE_KEY = 'notes-app-proto3-v2';

// ── localStorage helpers ──────────────────────────────────────────────────────

function clearStorage() {
  localStorage.removeItem(STORAGE_KEY);
}

function getStorage() {
  return JSON.parse(localStorage.getItem(STORAGE_KEY));
}

// ── Setup / teardown ──────────────────────────────────────────────────────────

beforeEach(() => {
  clearStorage();
});

afterEach(() => {
  clearStorage();
});

// ── DOM scope helpers ─────────────────────────────────────────────────────────
// File names appear in BOTH the sidebar and the editor header. Scope queries to
// avoid "found multiple elements" errors.

function leftPanel() {
  return document.querySelector('.left-panel');
}

function editorHeader() {
  return document.querySelector('.editor-header');
}

function workspaceList() {
  return document.querySelector('.workspace-list');
}

function leftPanelHeader() {
  return document.querySelector('.left-panel-header');
}

describe('App — initial state', () => {
  it('renders the default panel title', () => {
    render(<App />);
    expect(screen.getByText('Workspaces')).toBeInTheDocument();
  });

  it('creates a default workspace and file on first load', () => {
    render(<App />);
    expect(screen.getByText('My Workspace')).toBeInTheDocument();
    // "Note 1" appears in both sidebar and editor header — use getAllByText
    expect(screen.getAllByText('Note 1').length).toBeGreaterThan(0);
  });

  it('shows the editor for the default file', () => {
    render(<App />);
    expect(within(editorHeader()).getByText('Note 1')).toBeInTheDocument();
    expect(screen.getByText('1 entry')).toBeInTheDocument();
  });

  it('persists initial state to localStorage on mount', () => {
    render(<App />);
    const stored = getStorage();
    expect(stored).toBeTruthy();
    expect(stored.workspaces).toHaveLength(1);
    expect(stored.workspaces[0].name).toBe('My Workspace');
  });
});

describe('App — localStorage restore', () => {
  it('restores state from localStorage on load', () => {
    const wsId = 'ws-seed';
    const fileId = 'f-seed';
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        panelTitle: 'My Panels',
        workspaces: [
          {
            id: wsId,
            name: 'Seeded Workspace',
            expanded: true,
            files: [{ id: fileId, name: 'Seeded Note', lines: [] }],
          },
        ],
        activeWorkspaceId: wsId,
        activeFileId: fileId,
      })
    );
    render(<App />);
    expect(screen.getByText('My Panels')).toBeInTheDocument();
    expect(screen.getByText('Seeded Workspace')).toBeInTheDocument();
    expect(screen.getAllByText('Seeded Note').length).toBeGreaterThan(0);
  });

  it('falls back to default state when localStorage is empty', () => {
    render(<App />);
    expect(screen.getByText('My Workspace')).toBeInTheDocument();
  });

  it('falls back to default state when localStorage contains invalid JSON', () => {
    localStorage.setItem(STORAGE_KEY, 'not-json{{{');
    render(<App />);
    expect(screen.getByText('My Workspace')).toBeInTheDocument();
  });
});

describe('App — workspace CRUD', () => {
  it('creates a new workspace when + is clicked in the header', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTitle('New Workspace'));
    expect(screen.getByText('New Workspace')).toBeInTheDocument();
  });

  it('persists the new workspace to localStorage', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTitle('New Workspace'));
    const stored = getStorage();
    expect(stored.workspaces).toHaveLength(2);
  });

  it('renames a workspace via double-click on its name', async () => {
    const user = userEvent.setup();
    render(<App />);
    // Get the workspace item element before triggering edit (so we can scope after)
    const wsItem = screen.getByText('My Workspace').closest('.workspace-item');
    await user.dblClick(screen.getByText('My Workspace'));
    // Scope textbox to the workspace item — avoids matching Line contenteditable + ChatPanel input
    const input = within(wsItem).getByRole('textbox');
    await user.clear(input);
    await user.type(input, 'Renamed WS');
    await user.keyboard('{Enter}');
    expect(screen.getByText('Renamed WS')).toBeInTheDocument();
    expect(screen.queryByText('My Workspace')).not.toBeInTheDocument();
  });

  it('deletes a workspace and clears active file', async () => {
    const user = userEvent.setup();
    render(<App />);
    const wsItem = screen.getByText('My Workspace').closest('.workspace-item');
    const wsRow = within(wsItem).getByText('▾').closest('.workspace-row');
    // Delete button is always in DOM (just hidden via opacity) — findable by title regardless
    await user.click(within(wsRow).getByTitle('Delete Workspace'));
    expect(screen.queryByText('My Workspace')).not.toBeInTheDocument();
    expect(screen.getByText(/select a file to start editing/i)).toBeInTheDocument();
  });

  it('toggles workspace collapsed/expanded', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Note 1 is visible in the sidebar (workspace expanded by default)
    expect(within(workspaceList()).getByText('Note 1')).toBeInTheDocument();

    // Click the arrow to collapse
    await user.click(screen.getByText('▾'));
    // Note 1 should be gone from the sidebar (still visible in editor header)
    expect(within(workspaceList()).queryByText('Note 1')).not.toBeInTheDocument();

    // Click again to expand
    await user.click(screen.getByText('▸'));
    expect(within(workspaceList()).getByText('Note 1')).toBeInTheDocument();
  });
});

describe('App — file CRUD', () => {
  it('creates a new file in a workspace', async () => {
    const user = userEvent.setup();
    render(<App />);
    const wsItem = screen.getByText('My Workspace').closest('.workspace-item');
    const wsRow = within(wsItem).getByText('▾').closest('.workspace-row');
    await user.click(within(wsRow).getByTitle('New File'));
    // "Untitled" appears in both sidebar and editor header — assert it exists somewhere
    expect(screen.getAllByText('Untitled').length).toBeGreaterThanOrEqual(2);
  });

  it('persists the new file to localStorage', async () => {
    const user = userEvent.setup();
    render(<App />);
    const wsItem = screen.getByText('My Workspace').closest('.workspace-item');
    const wsRow = within(wsItem).getByText('▾').closest('.workspace-row');
    await user.click(within(wsRow).getByTitle('New File'));
    const stored = getStorage();
    expect(stored.workspaces[0].files).toHaveLength(2);
  });

  it('selects a file when clicked in the sidebar', async () => {
    const user = userEvent.setup();
    const wsId = 'ws-1';
    const f1Id = 'f-1';
    const f2Id = 'f-2';
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        panelTitle: 'Workspaces',
        workspaces: [
          {
            id: wsId,
            name: 'WS',
            expanded: true,
            files: [
              { id: f1Id, name: 'Alpha', lines: [] },
              { id: f2Id, name: 'Beta', lines: [] },
            ],
          },
        ],
        activeWorkspaceId: wsId,
        activeFileId: f1Id,
      })
    );
    render(<App />);
    // Beta is only in the sidebar at this point (Alpha is active in editor)
    await user.click(within(workspaceList()).getByText('Beta'));
    // After switching, Beta appears in both sidebar and editor header
    expect(within(editorHeader()).getByText('Beta')).toBeInTheDocument();
  });

  it('deletes a file and clears the editor when the active file is deleted', async () => {
    const user = userEvent.setup();
    render(<App />);
    // Scope to the sidebar so we don't match the editor header occurrence
    const fileRow = within(workspaceList()).getByText('Note 1').closest('.file-row');
    await user.click(within(fileRow).getByTitle('Delete File'));
    expect(within(workspaceList()).queryByText('Note 1')).not.toBeInTheDocument();
    expect(screen.getByText(/select a file to start editing/i)).toBeInTheDocument();
  });

  it('renames a file and reflects the change in the editor header', async () => {
    const user = userEvent.setup();
    render(<App />);
    // Find and double-click the file row in the sidebar
    const fileRow = within(workspaceList()).getByText('Note 1').closest('.file-row');
    await user.dblClick(within(fileRow).getByText('Note 1'));
    // Scope textbox to the file-row — InlineEdit input is inside it
    const input = within(fileRow).getByRole('textbox');
    await user.clear(input);
    await user.type(input, 'Sales Call');
    await user.keyboard('{Enter}');
    // Both sidebar and editor header should show the new name
    expect(screen.getAllByText('Sales Call').length).toBeGreaterThanOrEqual(2);
  });
});

describe('App — panel title', () => {
  it('allows renaming the panel title', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByText('Workspaces'));
    // Scope textbox to the panel header — avoids matching Line and ChatPanel inputs
    const input = within(leftPanelHeader()).getByRole('textbox');
    await user.clear(input);
    await user.type(input, 'Projects');
    await user.keyboard('{Enter}');
    expect(screen.getByText('Projects')).toBeInTheDocument();
  });

  it('persists the renamed panel title to localStorage', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByText('Workspaces'));
    const input = within(leftPanelHeader()).getByRole('textbox');
    await user.clear(input);
    await user.type(input, 'Projects');
    await user.keyboard('{Enter}');
    expect(getStorage().panelTitle).toBe('Projects');
  });
});
