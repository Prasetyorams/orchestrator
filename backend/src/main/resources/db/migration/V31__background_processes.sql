-- Background Processes: projects that need no screen (project.json
-- "runtimeOptions.requiresUserInteraction": false) run side by side, next to
-- the one job that uses the robot's desktop.
--
-- Packages published before this migration count as ordinary ones until they
-- are published again: nobody has read that setting from them.
ALTER TABLE packages ADD COLUMN is_background BOOLEAN NOT NULL DEFAULT FALSE;

-- How a claimed job actually runs: on a background slot, or on the desktop.
ALTER TABLE jobs ADD COLUMN is_background BOOLEAN NOT NULL DEFAULT FALSE;

-- The machine's own limit, separate from its runtimes, and the limit its Robot
-- Agent reports. An agent that reports none runs one job per robot, as before.
ALTER TABLE machines
    ADD COLUMN max_background_jobs INTEGER NOT NULL DEFAULT 8
        CONSTRAINT ck_machines_max_background_jobs CHECK (max_background_jobs BETWEEN 1 AND 64),
    ADD COLUMN agent_max_background_jobs INTEGER;
