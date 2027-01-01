-- 0025's quotes_call_id_dedupe_idx deduped on call_id alone, which means
-- a caller asking about a second, different job in the same call (a real
-- scenario — book-appointment has no such restriction either) would be
-- told "I've already got that priced up for you" instead of getting a
-- second quote. Rekey the dedupe to (call_id, service) so only a literal
-- retry of the same tool call is blocked.
--
-- Same idempotent/non-destructive conventions as 0001-0025: safe to re-run,
-- never drops a table or deletes a row.

drop index if exists quotes_call_id_dedupe_idx;

create unique index if not exists quotes_call_id_service_dedupe_idx
  on quotes (call_id, lower(service)) where call_id is not null;
