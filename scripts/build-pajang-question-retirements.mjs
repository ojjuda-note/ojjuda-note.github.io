import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root = new URL('../', import.meta.url);
const readable = process.argv.includes('--readable');
const manifestPath = readable
  ? 'features/pajang/content/question-retirements-20261210-readable.json'
  : 'features/pajang/content/question-retirements-20261210.json';
const migrationPath = readable
  ? 'supabase/migrations/20261210143000_pajang_readable_question_retirements.sql'
  : 'supabase/migrations/20261210140000_pajang_question_quality_retirements.sql';
const source = new URL(manifestPath, root);
const output = new URL(migrationPath, root);
const review = JSON.parse(readFileSync(source, 'utf8'));
const rows = review.retirements;
assert.ok(Array.isArray(rows) && rows.length > 0);
assert.equal(new Set(rows.map(row => `${row.kind}:${row.id}`)).size, rows.length);
for (const row of rows) {
  assert.ok(['question', 'balance'].includes(row.kind));
  assert.ok(Number.isInteger(row.id) && row.id > 0);
  assert.ok(Number.isInteger(row.revision) && row.revision >= 0);
  assert.match(row.samples_md5, /^[a-f0-9]{32}$/);
  assert.ok(row.prompt?.trim() && row.reason?.trim());
}
const data = JSON.stringify(rows.map(({kind,id,prompt,samples_md5,revision}) =>
  ({kind,id,prompt,samples_md5,revision})), null, 2);
assert.ok(!data.includes('$retirement_data$'));
assert.ok(!data.includes('$retire_questions$'));
const sql = `-- Retire reviewed low-quality daily questions without relabelling published rounds.
-- Review and reasons: ${manifestPath}
-- Regenerate with node scripts/build-pajang-question-retirements.mjs${readable ? ' --readable' : ''}.
-- Uses the existing editorial deletion fields and permanent publication ledger.
-- The single DO statement is atomic, including future assignment replenishment.
set local lock_timeout = '5s';

do $retire_questions$
declare
  reviewed constant jsonb := $retirement_data$${data}$retirement_data$::jsonb;
  item record;
  current_question record;
  current_balance pajang_private.balance_catalog;
  instant timestamptz;
  frontier record;
  effective_day date;
  frozen_before jsonb;
  history_before jsonb;
  replenished jsonb;
  changed_questions integer := 0;
  changed_balances integer := 0;
begin
  perform pg_advisory_xact_lock(72623061020428::bigint);
  lock table pajang_private.question_catalog, pajang_private.personality_question_catalog,
    pajang_private.relationship_question_catalog in share mode;
  lock table pajang_private.question_edits, pajang_private.balance_catalog in share row exclusive mode;
  instant := clock_timestamp();
  select * into strict frontier from pajang_private.question_exposed_frontier(instant);
  perform pajang_private.freeze_question_assignments(instant);
  select coalesce(jsonb_agg(to_jsonb(a) order by a.day,a.slot,a.kind),'[]'::jsonb)
    into frozen_before from pajang_private.question_assignments a where a.frozen;
  select coalesce(jsonb_agg(to_jsonb(h) order by h.day,h.slot),'[]'::jsonb)
    into history_before from pajang_private.question_window_history h;

  for item in select * from jsonb_to_recordset(reviewed)
    as r(kind text,id integer,prompt text,samples_md5 text,revision integer)
    order by kind,id
  loop
    if item.kind = 'question' then
      select * into current_question from pajang_private.managed_questions where id=item.id;
      if not found then
        if exists(select from pajang_private.question_edits e where e.id=item.id and e.deleted
          and e.prompt=item.prompt and md5(to_jsonb(e.samples)::text)=item.samples_md5) then
          continue;
        end if;
        raise exception 'Reviewed question % is missing or was changed',item.id;
      end if;
      if current_question.prompt is distinct from item.prompt
        or md5(to_jsonb(current_question.samples)::text) is distinct from item.samples_md5
        or current_question.revision is distinct from item.revision then
        raise exception 'Reviewed question % was changed; keep the newer edit',item.id;
      end if;
      insert into pajang_private.question_edits as e
        (id,prompt,samples,day,slot,deleted,revision,delivery_id)
        values(item.id,current_question.prompt,current_question.samples,null,null,true,
          current_question.revision+1,current_question.delivery_id)
        on conflict(id) do update set deleted=true,day=null,slot=null,revision=e.revision+1;
      changed_questions := changed_questions + 1;
    elsif item.kind = 'balance' then
      select * into current_balance from pajang_private.balance_catalog where question_index=item.id;
      if not found or current_balance.prompt is distinct from item.prompt
        or md5(to_jsonb(current_balance.choices)::text) is distinct from item.samples_md5 then
        raise exception 'Reviewed balance question % is missing or was changed',item.id;
      end if;
      if current_balance.deleted_from is not null then continue; end if;
      if current_balance.revision is distinct from item.revision then
        raise exception 'Reviewed balance question % was changed; keep the newer edit',item.id;
      end if;
      -- Match the existing admin deletion policy. Already exposed previews stay.
      select greatest((instant at time zone 'Asia/Seoul')::date+1,
        coalesce(max(a.day)+1,(instant at time zone 'Asia/Seoul')::date+1))
        into effective_day from pajang_private.question_assignments a
        where a.frozen and a.source_key='balance:'||item.id::text;
      update pajang_private.balance_catalog set deleted_from=effective_day,revision=revision+1
        where question_index=item.id;
      changed_balances := changed_balances + 1;
    else
      raise exception 'Unknown reviewed question kind %',item.kind;
    end if;
  end loop;

  if not exists(select from pajang_private.managed_questions where kind in ('성향','연애') and day is null)
    or not exists(select from pajang_private.balance_catalog where deleted_from is null) then
    raise exception 'Question retirement would exhaust a required question pool';
  end if;
  if changed_questions+changed_balances > 0 then
    replenished := pajang_private.replenish_question_assignments(true);
    if coalesce((replenished->>'unavailable')::integer,1) <> 0 then
      raise exception 'Question retirement would leave an unfilled future round';
    end if;
  end if;

  if exists(select from pajang_private.question_assignments a
    join jsonb_to_recordset(reviewed) as r(kind text,id integer)
      on a.source_key=(case r.kind when 'question' then 'question:' else 'balance:' end)||r.id::text
    where not a.frozen and (a.day,a.slot)>(frontier.day,frontier.slot)) then
    raise exception 'A retired question remains in an unexposed future round';
  end if;
  if frozen_before is distinct from (select coalesce(jsonb_agg(to_jsonb(a) order by a.day,a.slot,a.kind),'[]'::jsonb)
      from pajang_private.question_assignments a where a.frozen)
    or history_before is distinct from (select coalesce(jsonb_agg(to_jsonb(h) order by h.day,h.slot),'[]'::jsonb)
      from pajang_private.question_window_history h) then
    raise exception 'Published question history changed during retirement';
  end if;
  perform pajang_private.assert_question_frontier(frontier.day,frontier.slot);
  raise notice 'Retired % ordinary questions and % balance questions; published history preserved',
    changed_questions,changed_balances;
end;
$retire_questions$;
`;
if (process.argv.includes('--check')) {
  assert.equal(readFileSync(output, 'utf8'), sql, 'Retirement migration must match its reviewed manifest');
} else {
  writeFileSync(output, sql);
}
console.log(`Reviewed question retirements: ${rows.length}; ${fileURLToPath(output)}`);
