-- Areas without a colour take the palette in order within their project (position = ord, then name),
-- the same slot the UI used to show for them, so nothing visibly changes in the task pane or settings.
UPDATE areas SET color = CASE (
  SELECT count(*) FROM areas a2
  WHERE a2.project_id = areas.project_id
    AND (a2.ord < areas.ord OR (a2.ord = areas.ord AND a2.name < areas.name))
) % 8
  WHEN 0 THEN '#6E7CF5'
  WHEN 1 THEN '#D9892B'
  WHEN 2 THEN '#3FA796'
  WHEN 3 THEN '#B66AD0'
  WHEN 4 THEN '#7A8B99'
  WHEN 5 THEN '#E07A5F'
  WHEN 6 THEN '#4E9BD6'
  ELSE '#9AA24A'
END
WHERE color IS NULL;
