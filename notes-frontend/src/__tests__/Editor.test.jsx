import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import Editor from '../components/Editor.jsx';

const makeLine = (text = '', collapsed = false) => ({
  id: crypto.randomUUID(),
  text,
  collapsed,
});

const makeFile = (overrides = {}) => ({
  id: 'file-1',
  name: 'My Note',
  lines: [makeLine('First entry'), makeLine('Second entry')],
  ...overrides,
});

describe('Editor', () => {
  // ── Empty / no-file state ─────────────────────────────────────────────────

  it('renders empty-state prompt when no file is provided', () => {
    render(<Editor file={null} onSave={vi.fn()} onRename={vi.fn()} />);
    expect(screen.getByText(/select a file to start editing/i)).toBeInTheDocument();
  });

  it('does not render the editor body when no file is provided', () => {
    render(<Editor file={null} onSave={vi.fn()} onRename={vi.fn()} />);
    expect(screen.queryByText('My Note')).not.toBeInTheDocument();
  });

  // ── Header ────────────────────────────────────────────────────────────────

  it('renders the file name in the header', () => {
    render(<Editor file={makeFile()} onSave={vi.fn()} onRename={vi.fn()} />);
    expect(screen.getByText('My Note')).toBeInTheDocument();
  });

  it('shows correct entry count for multiple lines', () => {
    render(<Editor file={makeFile()} onSave={vi.fn()} onRename={vi.fn()} />);
    expect(screen.getByText('2 entries')).toBeInTheDocument();
  });

  it('uses singular "entry" for a single line', () => {
    const file = makeFile({ lines: [makeLine('Solo')] });
    render(<Editor file={file} onSave={vi.fn()} onRename={vi.fn()} />);
    expect(screen.getByText('1 entry')).toBeInTheDocument();
  });

  // ── Line rendering ────────────────────────────────────────────────────────

  it('renders a collapse toggle button for each line', () => {
    render(<Editor file={makeFile()} onSave={vi.fn()} onRename={vi.fn()} />);
    // Each line has a ▼ or ▶ toggle button
    const toggles = screen.getAllByTitle('Collapse entry');
    expect(toggles).toHaveLength(2);
  });

  it('renders an expand toggle for collapsed lines', () => {
    const file = makeFile({
      lines: [makeLine('Collapsed line', true), makeLine('Normal line', false)],
    });
    render(<Editor file={file} onSave={vi.fn()} onRename={vi.fn()} />);
    expect(screen.getByTitle('Expand entry')).toBeInTheDocument();
    expect(screen.getByTitle('Collapse entry')).toBeInTheDocument();
  });

  it('renders a single blank line when file has no lines', () => {
    const file = makeFile({ lines: [] });
    render(<Editor file={file} onSave={vi.fn()} onRename={vi.fn()} />);
    expect(screen.getByText('1 entry')).toBeInTheDocument();
  });

  // ── Collapse toggle ───────────────────────────────────────────────────────

  it('calls onSave when a collapse toggle is clicked', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<Editor file={makeFile()} onSave={onSave} onRename={vi.fn()} />);
    await user.click(screen.getAllByTitle('Collapse entry')[0]);
    expect(onSave).toHaveBeenCalled();
  });

  // ── Rename ────────────────────────────────────────────────────────────────

  it('calls onRename when file name is edited and committed', async () => {
    const user = userEvent.setup();
    const onRename = vi.fn();
    render(<Editor file={makeFile()} onSave={vi.fn()} onRename={onRename} />);
    await user.click(screen.getByText('My Note'));
    // Scope to editor-header: avoids matching Line contenteditable elements (also textboxes)
    const header = document.querySelector('.editor-header');
    const input = within(header).getByRole('textbox');
    await user.clear(input);
    await user.type(input, 'Renamed Note');
    await user.keyboard('{Enter}');
    expect(onRename).toHaveBeenCalledWith('Renamed Note');
  });
});
