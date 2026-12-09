-- 0019_quote_autosave.sql
-- The بيان أسعار screen saves while he types, so a statement needs an update path:
-- the first background save creates the row (and takes its Q number), every later
-- one updates the same row instead of leaving a trail of half-typed statements.
-- printed_at marks the ones he actually previewed and printed, so the saved list can
-- tell a draft from a statement that went to a customer.
alter table public.quotes add column if not exists printed_at timestamptz;
alter table public.quotes add column if not exists updated_at timestamptz;

create or replace function public.save_quote(p jsonb) returns uuid
language plpgsql set search_path = public as $$
declare
  v_id    uuid := nullif(p->>'id', '')::uuid;
  v_no    text := nullif(p->>'no', '');
  v_tries int := 0;
begin
  if v_id is not null then
    update public.quotes set
      date       = coalesce(nullif(p->>'date', '')::date, date),
      valid_days = coalesce(nullif(p->>'valid_days', '')::int, valid_days),
      party_id   = nullif(p->>'party_id', '')::uuid,
      customer   = coalesce(p->'customer', customer),
      lines      = coalesce(p->'lines', lines),
      with_qty   = coalesce((p->>'with_qty')::boolean, with_qty),
      discount   = coalesce(nullif(p->>'discount', '')::numeric, discount),
      note       = nullif(p->>'note', ''),
      total      = coalesce(nullif(p->>'total', '')::numeric, total),
      printed_at = case when (p->>'printed')::boolean is true then now() else printed_at end,
      updated_at = now()
     where id = v_id;
    if not found then raise exception 'البيان مش موجود'; end if;
    return v_id;
  end if;

  loop
    v_tries := v_tries + 1;
    begin
      v_no := coalesce(v_no, next_doc_no('Q'));
      insert into public.quotes (no, date, valid_days, party_id, customer, lines,
                                 with_qty, discount, note, total, printed_at)
      values (v_no,
              coalesce(nullif(p->>'date', '')::date, (now() at time zone 'Africa/Cairo')::date),
              coalesce(nullif(p->>'valid_days', '')::int, 15),
              nullif(p->>'party_id', '')::uuid,
              coalesce(p->'customer', '{}'::jsonb),
              coalesce(p->'lines', '[]'::jsonb),
              coalesce((p->>'with_qty')::boolean, false),
              coalesce(nullif(p->>'discount', '')::numeric, 0),
              nullif(p->>'note', ''),
              coalesce(nullif(p->>'total', '')::numeric, 0),
              case when (p->>'printed')::boolean is true then now() end)
      returning id into v_id;
      exit;
    exception when unique_violation then
      v_no := null;
      if v_tries >= 5 then raise; end if;
    end;
  end loop;
  return v_id;
end $$;

grant execute on function public.save_quote(jsonb) to authenticated;
