-- Supports the new booking detail page: links an AI-booked appointment back
-- to the Retell call that created it (so a real recording can be offered,
-- never a fabricated one), and records when an appointment was genuinely
-- rescheduled (so the dashboard can show "Moved" only when that actually
-- happened, not as a guess).
alter table appointments add column if not exists retell_call_id text;
alter table appointments add column if not exists rescheduled_at timestamptz;

create index if not exists appointments_retell_call_id_idx on appointments (retell_call_id);
