/** Pane-only line icons (24 grid, currentColor, decorative), drawn like ui/Icon. */
const PATHS = {
  pencil: 'M4 20h4L19 9a2.8 2.8 0 00-4-4L4 16zM13.5 6.5l4 4',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
} as const;

export function PaneIcon({ name, size = 13 }: { name: keyof typeof PATHS; size?: 12 | 13 | 14 }) {
  return (
    <svg className="gp-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
