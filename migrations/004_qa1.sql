ALTER TABLE milestones ADD COLUMN "start" TEXT;

UPDATE projects SET archived_at = COALESCE(status_changed_at, created_at), status = 'active' WHERE status = 'paused' AND archived_at IS NULL;
UPDATE projects SET status = 'active' WHERE status = 'paused';
