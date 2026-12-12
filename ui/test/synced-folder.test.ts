import { describe, expect, it } from 'vitest';
import { isSyncedFolder } from '../src/lib/syncedFolder';

describe('isSyncedFolder', () => {
  it('isSyncedFolder catches iCloud, Dropbox, Google Drive, OneDrive', () => {
    expect(isSyncedFolder('/Users/sam/Library/Mobile Documents/com~apple~CloudDocs/Gameplan')).toBe(true);
    expect(isSyncedFolder('/Users/sam/Dropbox/Work')).toBe(true);
    expect(isSyncedFolder('/Users/sam/Library/CloudStorage/GoogleDrive-sam@x.com/My Drive')).toBe(true);
    expect(isSyncedFolder('/Volumes/Google Drive/x')).toBe(true);
    expect(isSyncedFolder('/Users/sam/OneDrive - Acme/Data')).toBe(true);
    expect(isSyncedFolder('/Users/sam/Documents/gp-test')).toBe(false);
    expect(isSyncedFolder('/Users/sam/Dropboxes-not')).toBe(false);
  });
});
