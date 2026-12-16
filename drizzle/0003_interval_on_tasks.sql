-- Intervals are set on tasks only; subtasks follow their task (SPEC §5.1).
-- Tasks with subtasks had no interval of their own and start at every round.
UPDATE "task" SET "interval_rounds" = 1
WHERE "parent_task_id" IS NOT NULL
   OR "id" IN (SELECT "parent_task_id" FROM "task" WHERE "parent_task_id" IS NOT NULL AND "archived_at" IS NULL);
