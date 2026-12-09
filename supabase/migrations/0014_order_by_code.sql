-- 0014: he wants the catalogue ordered by product code everywhere (p01, p02, ... p22),
-- not by the invoice sequence. The mechanism stays: sort_order on products, seeded from
-- the code, so new products still append at the end and no screen depends on a display sort.

with ranked as (
  select id, row_number() over (order by code) as rn
    from products
)
update products p set sort_order = ranked.rn * 10 from ranked where p.id = ranked.id;
