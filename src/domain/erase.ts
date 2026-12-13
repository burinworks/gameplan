import type { DatabaseSync } from 'node:sqlite';

export function eraseProjectRows(db: DatabaseSync, projectId: string): void {
  const ms = 'SELECT id FROM milestones WHERE project_id = ?';
  const ts = `SELECT id FROM tasks WHERE milestone_id IN (${ms})`;
  const run = (sql: string, ...args: string[]): void => void db.prepare(sql).run(...args);
  run(`DELETE FROM task_log WHERE task_id IN (${ts})`, projectId);
  run(`DELETE FROM todos WHERE task_id IN (${ts})`, projectId);
  run(`DELETE FROM attachments WHERE task_id IN (${ts})`, projectId);
  run(`DELETE FROM dependencies WHERE from_task_id IN (${ts}) OR to_task_id IN (${ts}) OR to_milestone_id IN (${ms})`, projectId, projectId, projectId);
  run(`DELETE FROM day_plan_items WHERE task_id IN (${ts})`, projectId);
  run(`DELETE FROM tasks WHERE milestone_id IN (${ms})`, projectId);
  run('DELETE FROM milestones WHERE project_id = ?', projectId);
  run('DELETE FROM areas WHERE project_id = ?', projectId);
  run('DELETE FROM events WHERE project_id = ?', projectId);
  run('DELETE FROM projects WHERE id = ?', projectId);
}
