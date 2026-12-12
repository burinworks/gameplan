INSERT OR REPLACE INTO settings (key, value_json)
SELECT 'notify_daily', 'false'
WHERE EXISTS (SELECT 1 FROM settings WHERE key = 'notify_due' AND value_json = '"off"')
  AND NOT EXISTS (SELECT 1 FROM settings WHERE key = 'notify_digest' AND value_json = 'true');

INSERT OR REPLACE INTO settings (key, value_json)
SELECT 'notify_time', value_json FROM settings
WHERE key = CASE
  WHEN EXISTS (SELECT 1 FROM settings WHERE key = 'notify_due' AND value_json = '"off"')
   AND EXISTS (SELECT 1 FROM settings WHERE key = 'notify_digest' AND value_json = 'true')
  THEN 'notify_digest_time'
  ELSE 'notify_due_time'
END;

DELETE FROM settings WHERE key = 'notify_due' AND value_json = '"off"';
DELETE FROM settings WHERE key IN ('notify_digest', 'notify_digest_time', 'notify_due_time');

INSERT OR REPLACE INTO settings (key, value_json)
SELECT 'ui_scale', CASE value_json WHEN '"s"' THEN '90' WHEN '"l"' THEN '110' ELSE '100' END
FROM settings WHERE key = 'text_size';

DELETE FROM settings WHERE key = 'text_size';
