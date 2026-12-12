INSERT OR REPLACE INTO settings (key, value_json)
SELECT 'notify_reminders', 'false' FROM settings WHERE key = 'notify_due' AND value_json = '"off"';

INSERT OR REPLACE INTO settings (key, value_json)
SELECT 'notify_reminders_time', value_json FROM settings WHERE key = 'notify_due_time';

INSERT OR REPLACE INTO settings (key, value_json)
SELECT 'notify_summary', value_json FROM settings WHERE key = 'notify_digest';

INSERT OR REPLACE INTO settings (key, value_json)
SELECT 'notify_summary_time', value_json FROM settings WHERE key = 'notify_digest_time';

DELETE FROM settings WHERE key = 'notify_due' AND value_json = '"off"';
DELETE FROM settings WHERE key IN ('notify_digest', 'notify_digest_time', 'notify_due_time', 'text_size');
