import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { describe, expect, it, vi } from 'vitest';
import { Inbox } from '../src/screens/inbox/Inbox';
import { CaptureInput } from '../src/ui/CaptureInput';
import { Toaster } from '../src/ui/Toaster';
import { inboxPayload, projects } from './fixtures/inbox';
import { mockFetch } from './setup';

function Harness({ onSubmit = () => {}, initial = '', variant }: { onSubmit?: () => void; initial?: string; variant?: 'overlay' | 'inline' }) {
  const [v, setV] = useState(initial);
  return (
    <>
      <CaptureInput label="Capture" placeholder="Capture…" value={v} onChange={setV} onSubmit={onSubmit} variant={variant} />
      <button type="button">elsewhere</button>
    </>
  );
}

describe('CaptureInput', () => {
  it('single line looks like a field: one row, no multiline classes', () => {
    render(<Harness initial="one" />);
    const box = screen.getByRole('textbox', { name: 'Capture' });
    expect(box.tagName).toBe('TEXTAREA');
    expect(box).toHaveAttribute('rows', '1');
    expect(box.closest('.gp-capture')).not.toHaveClass('is-multiline');
  });

  it('Enter submits, Shift+Enter adds a line and expands', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    const box = screen.getByRole('textbox', { name: 'Capture' });
    await user.type(box, 'one{Shift>}{Enter}{/Shift}two');
    expect(box).toHaveValue('one\ntwo');
    expect(box.closest('.gp-capture')).toHaveClass('is-expanded');
    expect(screen.getByText('New line')).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(box).toHaveValue('one\ntwo');
  });

  it('paste keeps newlines', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const box = screen.getByRole('textbox', { name: 'Capture' });
    box.focus();
    await user.paste('a\nb\nc');
    expect(box).toHaveValue('a\nb\nc');
  });

  it('Enter during IME composition does not submit', () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', isComposing: true });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', keyCode: 229 });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('blur collapses to one line with a +N lines badge; focus expands again', async () => {
    const user = userEvent.setup();
    render(<Harness initial={'a\nb\nc'} />);
    const box = screen.getByRole('textbox');
    act(() => box.focus());
    expect(box.closest('.gp-capture')).toHaveClass('is-expanded');
    await user.click(screen.getByRole('button', { name: 'elsewhere' }));
    expect(screen.getByText('+2 lines')).toBeInTheDocument();
    expect(box.closest('.gp-capture')).not.toHaveClass('is-expanded');
    act(() => box.focus());
    expect(box.closest('.gp-capture')).toHaveClass('is-expanded');
    expect(screen.queryByText('+2 lines')).toBeNull();
  });

  it('one extra line is singular in the badge', () => {
    render(<Harness initial={'a\nb'} />);
    expect(screen.getByText('+1 line')).toBeInTheDocument();
  });

  it('Esc blurs the expanded box', async () => {
    const user = userEvent.setup();
    render(<Harness initial={'a\nb'} />);
    const box = screen.getByRole('textbox');
    act(() => box.focus());
    await user.keyboard('{Escape}');
    expect(box).not.toHaveFocus();
  });

  it('inline variant (Inbox page) is always multiline with both hints, and has no overlay', () => {
    render(<Harness variant="inline" />);
    const root = screen.getByRole('textbox', { name: 'Capture' }).closest('.gp-capture')!;
    expect(root).toHaveClass('is-inline');
    expect(root).not.toHaveClass('is-expanded');
    expect(screen.getByText('New line')).toBeInTheDocument();
    expect(screen.getByText('Add')).toBeInTheDocument();
  });

  it('over the limit shows an error and keeps the text', async () => {
    const user = userEvent.setup();
    mockFetch({
      '/api/inbox': inboxPayload([]),
      '/api/projects': projects,
      'POST /api/inbox': () => Response.json({ error: { code: 'invalid', message: 'an inbox item is at most 20000 characters (got 20001)' } }, { status: 400 }),
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <Router hook={memoryLocation({ path: '/inbox' }).hook}>
          <Inbox />
          <Toaster />
        </Router>
      </QueryClientProvider>,
    );
    const box = screen.getByRole('textbox', { name: 'Capture' });
    box.focus();
    await user.paste('x'.repeat(20001));
    await user.keyboard('{Enter}');
    expect(await screen.findByText(/at most 20000 characters/)).toBeInTheDocument();
    expect(box).toHaveValue('x'.repeat(20001));
  });
});
