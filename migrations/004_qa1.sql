-- QA round 1: milestones get an optional start date.
ALTER TABLE milestones ADD COLUMN "start" TEXT;
