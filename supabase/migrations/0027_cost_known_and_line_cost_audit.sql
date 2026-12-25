-- ---------------------------------------------------------------------------
-- 1) التغليف المسجّل بسعر صفر يبقى تغليف معروف
--
-- الأصناف اللي بتتباع من غير علبة ولا كرتونة (ليد بروفايل ولفة ليد) مش معناها
-- إن تكلفتها مجهولة — معناها إن التغليف بصفر. قبل كده الـ view كان بيحوّل
-- السعر الصفر لـ NULL ويسيب التكلفة «مجهولة»، فربح البيع كان بيتحسب على سعر
-- المصنع بالاحتياطي ومش مسجل. دلوقتي: مربوط = معروف، والسعر اللي في السجل هو
-- اللي بيتحسب، ولو صفر يبقى صفر.
-- ---------------------------------------------------------------------------

drop view if exists public.v_product_cost;
create view public.v_product_cost with (security_invoker = true) as
with parts as (
  select p.id            as product_id,
         p.per_carton,
         p.factory_price,
         p.wholesale_price,
         b.price         as piece_price,
         c.price         as carton_price,
         (b.id is not null) as has_box,
         (c.id is not null) as has_carton
    from public.products p
    left join public.packaging b on b.id = p.box_id
    left join public.packaging c on c.id = p.carton_id
), costed as (
  select product_id, per_carton, factory_price, wholesale_price, piece_price, carton_price,
         case when has_box and has_carton
              then piece_price + carton_price / per_carton end        as pack_cost,
         case when has_box and has_carton
              then factory_price + piece_price + carton_price / per_carton end as unit_cost,
         (has_box and has_carton)                                       as cost_known
    from parts
)
select product_id,
       piece_price                                    as pack_cost_piece,
       carton_price                                   as pack_cost_carton,
       pack_cost,
       unit_cost,
       cost_known,
       wholesale_price,
       case when cost_known then round(wholesale_price - unit_cost, 2) end          as profit_piece,
       case when cost_known and unit_cost > 0
            then round((wholesale_price - unit_cost) / unit_cost * 100) end         as profit_pct,
       case when per_carton > 0 then round(wholesale_price * per_carton, 2) end     as carton_price
  from costed;

-- ---------------------------------------------------------------------------
-- 2) أثر تدقيق لتكلفة سطر الفاتورة
--
-- تكلفة السطر بتتجمّد وقت الكتابة ومحدش بيعدّلها في الشغل العادي. لو اتعدّلت
-- (زي تصحيح تكلفة سطور اتكتبت قبل ما التغليف يتسجل) لازم يفضل أثر: مين، إمتى،
-- من كام لكام، وليه.
-- ---------------------------------------------------------------------------

create table if not exists public.invoice_line_cost_edits (
  id         uuid primary key default gen_random_uuid(),
  line_id    uuid not null references public.invoice_lines(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  before     numeric(12,2),
  after      numeric(12,2),
  reason     text,
  changed_by uuid default auth.uid(),
  changed_at timestamptz not null default now()
);

alter table public.invoice_line_cost_edits enable row level security;

drop policy if exists line_cost_edits_read on public.invoice_line_cost_edits;
create policy line_cost_edits_read on public.invoice_line_cost_edits for select
  using (app_role() in ('owner', 'accountant'));
