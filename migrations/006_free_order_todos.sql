UPDATE todos SET after_json = '[]'
WHERE archived_at IS NULL
  AND json_array_length(after_json) = 1
  AND json_extract(after_json, '$[0]') = (
    SELECT p.id FROM todos p
    WHERE p.task_id = todos.task_id AND p.archived_at IS NULL AND p.ord < todos.ord
    ORDER BY p.ord DESC LIMIT 1
  );
