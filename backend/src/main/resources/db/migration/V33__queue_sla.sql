-- Queue SLA, read by Monitoring > Queues and SLA: how long an item may wait
-- before it is at risk and before it is overdue, and the process that works
-- through the queue. All three stay NULL for a queue without an SLA.
ALTER TABLE queues
    ADD COLUMN sla_minutes      INTEGER,
    ADD COLUMN risk_sla_minutes INTEGER,
    ADD COLUMN sla_process_name VARCHAR(200),
    ADD CONSTRAINT ck_queues_sla CHECK (
        (sla_minutes IS NULL AND risk_sla_minutes IS NULL AND sla_process_name IS NULL)
        OR (sla_minutes > 0 AND sla_process_name IS NOT NULL
            AND (risk_sla_minutes IS NULL OR risk_sla_minutes BETWEEN 1 AND sla_minutes - 1)));
