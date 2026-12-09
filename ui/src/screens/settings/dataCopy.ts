const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
export const countsLine = (c: { projects: number; tasks: number }) => `${plural(c.projects, 'project')} · ${plural(c.tasks, 'task')}`;
