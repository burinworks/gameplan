import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ShortcutRecorder } from '../src/ui/ShortcutRecorder';

function start(onRecording?: (on: boolean) => void) {
  const onRecord = vi.fn();
  render(<ShortcutRecorder label="Quick add" value={null} onRecord={onRecord} onClear={() => {}} onRecording={onRecording} />);
  fireEvent.click(screen.getByRole('button', { name: 'Quick add: record shortcut' }));
  return { onRecord, field: screen.getByRole('button', { name: 'Type a shortcut for Quick add' }) };
}

describe('ShortcutRecorder', () => {
  it('shows held modifiers while you type', () => {
    const { field } = start();
    fireEvent.keyDown(field, { key: 'Meta', code: 'MetaLeft', metaKey: true });
    expect(field).toHaveTextContent('⌘');
    fireEvent.keyDown(field, { key: 'Shift', code: 'ShiftLeft', metaKey: true, shiftKey: true });
    expect(field).toHaveTextContent('⇧⌘');
  });

  it('explains a key pressed without ⌘, ⌃ or ⌥', () => {
    const { field, onRecord } = start();
    fireEvent.keyDown(field, { key: 'k', code: 'KeyK' });
    expect(onRecord).not.toHaveBeenCalled();
    expect(field).toHaveTextContent('Add ⌘, ⌃ or ⌥');
  });

  it('records a full combination', () => {
    const { field, onRecord } = start();
    fireEvent.keyDown(field, { key: 'g', code: 'KeyG', metaKey: true, shiftKey: true });
    expect(onRecord).toHaveBeenCalledWith('Cmd+Shift+G');
  });

  it('reports recording on and off so global hotkeys can pause', () => {
    const onRecording = vi.fn();
    const { field } = start(onRecording);
    expect(onRecording).toHaveBeenLastCalledWith(true);
    fireEvent.keyDown(field, { key: 'Escape', code: 'Escape' });
    expect(onRecording).toHaveBeenLastCalledWith(false);
  });
});
