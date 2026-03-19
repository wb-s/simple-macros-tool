import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import InlineEdit from '../components/InlineEdit.jsx';

describe('InlineEdit', () => {
  // ── Rendering ─────────────────────────────────────────────────────────────

  it('renders the value as a span when not editing', () => {
    render(<InlineEdit value="My Note" onCommit={vi.fn()} />);
    expect(screen.getByText('My Note')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('renders placeholder when value is empty', () => {
    render(<InlineEdit value="" onCommit={vi.fn()} placeholder="Untitled" />);
    expect(screen.getByText('Untitled')).toBeInTheDocument();
  });

  // ── Entering edit mode ─────────────────────────────────────────────────────

  it('enters edit mode on single click when trigger="click"', async () => {
    const user = userEvent.setup();
    render(<InlineEdit value="My Note" onCommit={vi.fn()} trigger="click" />);
    await user.click(screen.getByText('My Note'));
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  it('does NOT enter edit mode on single click when trigger="dblclick"', async () => {
    const user = userEvent.setup();
    render(<InlineEdit value="My Note" onCommit={vi.fn()} trigger="dblclick" />);
    await user.click(screen.getByText('My Note'));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('enters edit mode on double-click when trigger="dblclick"', async () => {
    const user = userEvent.setup();
    render(<InlineEdit value="My Note" onCommit={vi.fn()} trigger="dblclick" />);
    await user.dblClick(screen.getByText('My Note'));
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  it('pre-fills the input with the current value when entering edit mode', async () => {
    const user = userEvent.setup();
    render(<InlineEdit value="My Note" onCommit={vi.fn()} trigger="click" />);
    await user.click(screen.getByText('My Note'));
    expect(screen.getByRole('textbox')).toHaveValue('My Note');
  });

  // ── Committing ─────────────────────────────────────────────────────────────

  it('calls onCommit with trimmed new value when Enter is pressed', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<InlineEdit value="Old" onCommit={onCommit} trigger="click" />);
    await user.click(screen.getByText('Old'));
    const input = screen.getByRole('textbox');
    await user.clear(input);
    await user.type(input, '  New Name  ');
    await user.keyboard('{Enter}');
    expect(onCommit).toHaveBeenCalledWith('New Name');
  });

  it('calls onCommit on blur', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<InlineEdit value="Old" onCommit={onCommit} trigger="click" />);
    await user.click(screen.getByText('Old'));
    const input = screen.getByRole('textbox');
    await user.clear(input);
    await user.type(input, 'Changed');
    await user.tab(); // triggers blur
    expect(onCommit).toHaveBeenCalledWith('Changed');
  });

  it('does NOT call onCommit if value is unchanged', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<InlineEdit value="Same" onCommit={onCommit} trigger="click" />);
    await user.click(screen.getByText('Same'));
    await user.keyboard('{Enter}');
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('falls back to original value and does not call onCommit when draft is blank', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<InlineEdit value="Keep Me" onCommit={onCommit} trigger="click" />);
    await user.click(screen.getByText('Keep Me'));
    const input = screen.getByRole('textbox');
    await user.clear(input);
    await user.keyboard('{Enter}');
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByText('Keep Me')).toBeInTheDocument();
  });

  it('exits edit mode after committing', async () => {
    const user = userEvent.setup();
    render(<InlineEdit value="Name" onCommit={vi.fn()} trigger="click" />);
    await user.click(screen.getByText('Name'));
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  // ── Cancelling ─────────────────────────────────────────────────────────────

  it('reverts to original value and exits edit mode on Escape', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<InlineEdit value="Original" onCommit={onCommit} trigger="click" />);
    await user.click(screen.getByText('Original'));
    const input = screen.getByRole('textbox');
    await user.clear(input);
    await user.type(input, 'Changed');
    await user.keyboard('{Escape}');
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByText('Original')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  // ── External value sync ────────────────────────────────────────────────────

  it('updates displayed value when value prop changes while not editing', () => {
    const { rerender } = render(
      <InlineEdit value="First" onCommit={vi.fn()} trigger="click" />
    );
    expect(screen.getByText('First')).toBeInTheDocument();
    rerender(<InlineEdit value="Second" onCommit={vi.fn()} trigger="click" />);
    expect(screen.getByText('Second')).toBeInTheDocument();
  });
});
