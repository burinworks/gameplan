INSERT OR REPLACE INTO settings (key, value_json)
SELECT 'notify_reminders', value_json FROM settings WHERE key = 'notify_daily';

INSERT OR REPLACE INTO settings (key, value_json)
SELECT 'notify_summary', value_json FROM settings WHERE key = 'notify_daily';

INSERT OR REPLACE INTO settings (key, value_json)
SELECT 'notify_reminders_time', value_json FROM settings WHERE key = 'notify_time';

INSERT OR REPLACE INTO settings (key, value_json)
SELECT 'notify_summary_time', value_json FROM settings WHERE key = 'notify_time';

INSERT OR REPLACE INTO settings (key, value_json)
SELECT 'notify_reminders_excluded', value_json FROM settings WHERE key = 'notify_excluded_projects';

INSERT OR REPLACE INTO settings (key, value_json)
SELECT 'notify_summary_excluded', value_json FROM settings WHERE key = 'notify_excluded_projects';

DELETE FROM settings WHERE key IN ('notify_daily', 'notify_time', 'notify_excluded_projects', 'hotkey_popover');
