-- To-dos are free-order. Adding a to-do used to make it wait for the one before it; drop those
-- implicit links: an `after` that is exactly the live to-do right before it (by ord) in the same task.
-- Any other dependency (several, or one further back) was set on purpose and stays.
UPDATE todos SET after_json = '[]'
WHERE archived_at IS NULL
  AND json_array_length(after_json) = 1
  AND json_extract(after_json, '$[0]') = (
    SELECT p.id FROM todos p
    WHERE p.task_id = todos.task_id AND p.archived_at IS NULL AND p.ord < todos.ord
    ORDER BY p.ord DESC LIMIT 1
  );
