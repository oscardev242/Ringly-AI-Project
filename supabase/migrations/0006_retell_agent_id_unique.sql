-- Defense-in-depth: one Retell agent can only ever be tracked by one
-- business's retell_agents row. The app already checks this before an
-- import (lib/actions/agents.ts, importExistingAgent), using the
-- service-role client since RLS alone can't see across tenants to check it
-- — this index makes the same rule hold even if that check is ever bypassed
-- or a bug lets two inserts race.
--
-- A partial index (not a plain unique constraint) because retell_agent_id is
-- nullable: a row can exist in "error" status with no retell_agent_id yet
-- (see provisionRetellAgent's error-path insert), and multiple such rows
-- must stay allowed.
create unique index if not exists retell_agents_retell_agent_id_idx
  on retell_agents (retell_agent_id)
  where retell_agent_id is not null;
