const NAMES = ['Dropbox', 'Google Drive', 'GoogleDrive', 'OneDrive', 'CloudStorage'];

export function isSyncedFolder(path: string): boolean {
  if (/\/Library\/Mobile Documents(\/|$)/.test(path)) return true;
  return path.split('/').some((seg) => NAMES.some((n) => seg === n || seg.startsWith(`${n} `) || seg.startsWith(`${n}-`)));
}
