-- Marks a call started from "Test your receptionist" (a real Retell web
-- call, not a simulation) so it can be kept out of real-customer
-- automations, booking/customer writes, billing minutes and analytics,
-- while still being visible as a genuine call record.
alter table calls add column if not exists is_demo boolean not null default false;
