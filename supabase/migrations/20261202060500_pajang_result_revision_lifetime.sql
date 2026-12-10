-- A deleted result must never give its replacement the same revision. Otherwise
-- an old tab can share, hide, delete, or replace a newly private result.
-- Existing results and revisions are preserved; only future writes receive IDs.
set local lock_timeout = '5s';
lock table pajang_private.assessment_results in share row exclusive mode;

-- Deleted legacy counters are absent from MAX(revision). Reserve the high
-- integer range for new tokens so those old tabs cannot regain authority.
create sequence pajang_private.assessment_result_revisions as integer minvalue 1000000000 no cycle;
revoke all on sequence pajang_private.assessment_result_revisions from public,anon,authenticated,service_role;
select pg_catalog.setval('pajang_private.assessment_result_revisions'::regclass,
  greatest(1000000000,(select coalesce(max(revision),0)::bigint+1 from pajang_private.assessment_results)),false);

create function pajang_assessment_internal.assign_result_revision()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  new.revision:=pg_catalog.nextval('pajang_private.assessment_result_revisions'::regclass)::integer;
  return new;
end; $$;
revoke all on function pajang_assessment_internal.assign_result_revision() from public,anon,authenticated,service_role;

-- Runs for questionnaire upserts, manual MBTI selection, and visibility updates.
-- INSERT ON CONFLICT may consume two IDs, and rolled-back writes consume IDs too.
-- Gaps are intentional: callers compare the returned revision, never increment it.
create trigger assessment_results_revision before insert or update on pajang_private.assessment_results
  for each row execute function pajang_assessment_internal.assign_result_revision();

comment on sequence pajang_private.assessment_result_revisions is
  'Opaque positive integer revisions for all future assessment writes, including recreation after deletion. No answer or member history is retained by this sequence. Gaps after conflicts or rollbacks are expected.';
notify pgrst,'reload schema';
