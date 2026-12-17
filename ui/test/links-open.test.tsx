import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Attachment } from '../src/api/types';
import { isFileUrl, Links } from '../src/pane/Links';

const shell = vi.hoisted(() => ({ tauri: true, openFile: vi.fn(async (_u: string): Promise<string | null> => 'opened'), openUrl: vi.fn(async (_u: string) => undefined) }));
vi.mock('../src/shell/native', () => ({ isTauri: () => shell.tauri, native: { openFile: shell.openFile, openUrl: shell.openUrl } }));
const toasts = vi.hoisted(() => vi.fn());
vi.mock('../src/ui/toast', async (orig) => ({ ...(await orig<object>()), toast: toasts }));

const item = (id: string, kind: Attachment['kind'], url: string): Attachment => ({ id, kind, url, title: null, ref: null, state: null, actor: null }) as unknown as Attachment;

function mount(items: Attachment[]) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Links items={items} label="Deliverables" />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.clearAllMocks();
  shell.tauri = true;
});

describe('opening deliverables', () => {
  it('knows a file from a web link', () => {
    expect(isFileUrl('/Users/me/shot.png')).toBe(true);
    expect(isFileUrl('~/shot.png')).toBe(true);
    expect(isFileUrl('file:///Users/me/shot.png')).toBe(true);
    expect(isFileUrl('https://example.com/shot.png')).toBe(false);
  });

  it('a file opens through the shell, not as a page of the app', () => {
    mount([item('a', 'file', '/Users/me/shot.png')]);
    const click = fireEvent.click(screen.getByRole('link', { name: 'shot.png' }));
    expect(click).toBe(false);
    expect(shell.openFile).toHaveBeenCalledWith('/Users/me/shot.png');
    expect(shell.openUrl).not.toHaveBeenCalled();
  });

  it('a missing file says so', async () => {
    shell.openFile.mockResolvedValueOnce(null);
    mount([item('a', 'file', '~/gone.png')]);
    fireEvent.click(screen.getByRole('link', { name: 'gone.png' }));
    await waitFor(() => expect(toasts).toHaveBeenCalledWith({ message: "Couldn't find that file" }));
  });

  it('a web link opens in the browser through the shell', () => {
    mount([item('a', 'link', 'https://example.com/doc')]);
    const click = fireEvent.click(screen.getByRole('link', { name: 'example.com' }));
    expect(click).toBe(false);
    expect(shell.openUrl).toHaveBeenCalledWith('https://example.com/doc');
  });

  it('in a browser tab a web link stays a normal link and a file explains itself', () => {
    shell.tauri = false;
    mount([item('a', 'link', 'https://example.com/doc'), item('b', 'file', '/Users/me/shot.png')]);
    expect(fireEvent.click(screen.getByRole('link', { name: 'example.com' }))).toBe(true);
    expect(fireEvent.click(screen.getByRole('link', { name: 'shot.png' }))).toBe(false);
    expect(toasts).toHaveBeenCalledWith({ message: 'Files open from the Gameplan app' });
    expect(shell.openFile).not.toHaveBeenCalled();
  });
});
