-- Phase: Retell Agent Library (multi-agent support).
--
-- Why this is needed: retell_agents and phone_connections both currently
-- carry `unique (business_id)`, so a business can own exactly one agent and
-- one phone number. The agent-library/assignment/multi-number work explicitly
-- requested (browse all of a business's agents, assign/unassign/duplicate,
-- support multiple numbers) cannot be built on that constraint — this
-- migration relaxes it without touching any existing row's data.
--
-- Nothing here is destructive: no column is dropped, no row is deleted, no
-- type is narrowed. Existing jamieplumbing (and any other business's)
-- agent/phone rows keep their ids and values exactly as they are; the new
-- `phone_connections.retell_agent_id` backfill step below explicitly points
-- each existing phone connection at the agent it already implicitly used
-- (same business_id match), so the current assignment is preserved, not
-- reset.

-- 1. A business can now own multiple retell_agents rows (an agent library).
--    `assigned_at` marks "this is the one actively serving calls right now"
--    when a phone number's retell_agent_id (added below) isn't already more
--    specific — kept nullable and advisory, not enforced by a constraint,
--    since the real source of truth for "which agent answers this number" is
--    phone_connections.retell_agent_id.
alter table retell_agents drop constraint if exists one_retell_agent_per_business;
alter table retell_agents add column if not exists name text;
alter table retell_agents add column if not exists latest_version integer not null default 0;
alter table retell_agents add column if not exists published_version integer;
alter table retell_agents add column if not exists is_published boolean not null default false;
alter table retell_agents add column if not exists assigned_at timestamptz;

-- 2. A business can now own multiple phone_connections rows (multiple
--    numbers). Each number tracks which specific agent answers it —
--    previously implicit (the single retell_agents row for that business_id);
--    now explicit, since there can be more than one.
alter table phone_connections drop constraint if exists one_phone_connection_per_business;
alter table phone_connections add column if not exists retell_agent_id uuid references retell_agents(id) on delete set null;

-- Backfill: point every existing phone_connections row at the retell_agents
-- row that already belongs to the same business (the implicit 1:1 pairing
-- that held before this migration), so no existing assignment is lost.
update phone_connections pc
set retell_agent_id = ra.id
from retell_agents ra
where ra.business_id = pc.business_id
  and pc.retell_agent_id is null;

-- Mark every pre-existing agent as the assigned one for its business (same
-- reasoning — preserves current behavior for businesses that only have one).
update retell_agents
set assigned_at = now()
where assigned_at is null;

-- RLS/grants are unchanged — both tables already have owner-manage /
-- member-read policies scoped by business_id (0004_phone_integration.sql),
-- and nothing about those policies depended on the uniqueness constraints
-- just removed. No new policy is needed for a business to have more than one
-- row of either table; is_business_member/is_business_owner already cover
-- every row by business_id regardless of row count.
