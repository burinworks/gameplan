const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
export const countsLine = (c: { projects: number; tasks: number }) => `${plural(c.projects, 'project')} · ${plural(c.tasks, 'task')}`;

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB'];
  let v = n / 1024;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u += 1;
  }
  return `${v < 10 ? Math.round(v * 10) / 10 : Math.round(v)} ${units[u]}`;
}
