-- 0004_next_doc_no.sql
-- Fix for a defect in 0001_init.sql found while testing the sale write path:
-- next_doc_no() ran with the caller's rights, so its "max(no) + 1" only saw the
-- documents that caller's RLS allows. A driver (who sees only his own van's
-- sales) therefore got S-0001 again and collided with the office's S-0001 on
-- the global unique (type, no) index.
--
-- Two changes, nothing else:
--   * SECURITY DEFINER, so numbering reads every document of that type.
--   * VOLATILE instead of STABLE, so a retry after a collision (see
--     save_sale_invoice) recomputes against a fresh snapshot instead of
--     returning the same number for the whole statement.

create or replace function public.next_doc_no(prefix text) returns text
language sql volatile security definer set search_path = public as $$
  select prefix || '-' || lpad((coalesce(max(nullif(regexp_replace(no, '\D', '', 'g'), '')::int), 0) + 1)::text, 4, '0')
  from (
    select no from public.invoices
     where type = case prefix when 'S' then 'sale'::invoice_type
                               when 'F' then 'factory'::invoice_type
                               when 'K' then 'pack'::invoice_type end
    union all
    select no from public.quotes where prefix = 'Q'
  ) x
$$;

grant execute on function public.next_doc_no(text) to authenticated;
