-- Scope aplikasi eksternal bentuk UiPath Orchestrator (V28): OR.<Sumber>,
-- OR.<Sumber>.Read, OR.<Sumber>.Write — hanya untuk sumber yang punya endpoint
-- di /api/external/v1. Scope V27 dipetakan: processes:read → OR.Execution.Read,
-- jobs:read → OR.Jobs.Read, jobs:create dan jobs:cancel → OR.Jobs.Write,
-- folders:read → OR.Folders.Read.
ALTER TABLE external_app_scopes DROP CONSTRAINT external_app_scopes_scope_check;

INSERT INTO external_app_scopes (app_id, scope)
SELECT DISTINCT app_id,
       CASE scope
           WHEN 'processes:read' THEN 'OR.Execution.Read'
           WHEN 'jobs:read' THEN 'OR.Jobs.Read'
           WHEN 'folders:read' THEN 'OR.Folders.Read'
           ELSE 'OR.Jobs.Write'
       END
  FROM external_app_scopes
 WHERE scope IN ('processes:read', 'jobs:read', 'jobs:create', 'jobs:cancel', 'folders:read')
ON CONFLICT DO NOTHING;

DELETE FROM external_app_scopes
 WHERE scope IN ('processes:read', 'jobs:read', 'jobs:create', 'jobs:cancel', 'folders:read');

ALTER TABLE external_app_scopes ADD CONSTRAINT ck_external_app_scopes_scope CHECK (scope IN (
    'OR.Administration', 'OR.Administration.Read',
    'OR.Assets', 'OR.Assets.Read', 'OR.Assets.Write',
    'OR.Audit', 'OR.Audit.Read',
    'OR.Execution', 'OR.Execution.Read',
    'OR.Folders', 'OR.Folders.Read',
    'OR.Jobs', 'OR.Jobs.Read', 'OR.Jobs.Write',
    'OR.Machines', 'OR.Machines.Read',
    'OR.Monitoring', 'OR.Monitoring.Read',
    'OR.Queues', 'OR.Queues.Read', 'OR.Queues.Write',
    'OR.Robots', 'OR.Robots.Read'));
