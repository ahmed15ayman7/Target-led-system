# CLAUDE.md — instructions for building the Target system

You are building the production version of a sales & distribution system for **Target (تارجت)**, an Egyptian LED lamps/panels wholesaler. The behaviour and look are already decided and proven in a working prototype; your job is to reproduce them faithfully in Next.js + Supabase.

## Read first (in this order)
1. `docs/01-scope.md` — modules, phases, out of scope, open questions.
2. `docs/02-business-rules.md` — **the source of truth for every number.** Stock, cost, balances, FIFO overdue, van day closing, store order format.
3. `docs/03-roles-and-auth.md` — phone + password login, 4 roles, permission matrix.
4. `docs/04-data-model.md` and `supabase/migrations/0001_init.sql` — schema, views, functions, RLS (tested on Postgres 16).
5. `docs/05-screens.md` + `design/screenshots/` + `design/prototype/admin.html` — every screen. Open the prototype in a browser and click through it before building a screen.
6. `docs/06-design-system.md` + `design/tokens.css` — brand, type, components.

## Stack
- Next.js (App Router, TypeScript, Server Components + Server Actions), `@supabase/ssr`.
- Supabase Postgres + Auth (phone + password, **no public sign-up**, owner creates users with the service role on the server only).
- Styling: Tailwind mapped to `design/tokens.css` variables (or CSS modules using the tokens). RTL (`dir="rtl"`), Arabic UI copy in Egyptian Arabic, numbers in Western digits.
- Fonts via `next/font/google`: Cairo (600/700/800) + IBM Plex Sans Arabic (400/500/600).
- Icons: `lucide-react`.

## Non-negotiables
- **Never store running counters** (stock, balances). Derive them from movements via the SQL views (`v_product_stock`, `v_packaging_stock`, `v_party_balance`, `open_invoices()`), exactly as in the rules doc.
- **RLS is the security boundary.** UI hiding is convenience only. Never ship the service-role key to the client.
- Drivers read products through `products_public` (no cost columns) and only see/act on their own van.
- Credit (آجل) sales are **blocked** for customers without `credit_allowed`; over-limit and overdue are **warnings**.
- Selling more than the available stock at the chosen location is allowed with a clear warning.
- Cancelling an invoice (`status='cancelled'`) removes its effect; only `owner` can delete rows.
- Dates are Cairo-local `date`s; money is `numeric(12,2)`; phones are E.164 (`+20…`) in the DB and `01…` in the UI. Inputs must accept Arabic-Indic digits (٠-٩).
- Store order messages must keep the exact format in rules §12 so the paste-parser keeps working; the public store may also call `submit_store_order()`.
- Match the prototype's numbers: after seeding, packaging k01 = 4,880, factory balance = 19,575, Marawan balance = 45,753.60, main stock = 4,430 pieces.

## Suggested structure
```
app/
  login/page.tsx
  (app)/layout.tsx          sidebar + auth guard
  (app)/home | day | sales | quote | vans | orders | customers | credit | expenses | stock | suppliers | products | users
  store/page.tsx            public storefront (no auth)
  api/pdf/invoice/[id]/route.ts   server-side PDF (optional)
components/  Facets.tsx, Tile.tsx, Pill.tsx, DataTable.tsx, Modal.tsx, InvoiceEditor.tsx, InvoiceSheet.tsx, Timeline.tsx …
lib/  supabase/{server,client}.ts, format.ts (money, dates, phones), rules.ts (pure functions mirrored from the prototype for UI previews)
middleware.ts               redirect unauthenticated users to /login
```

## Build order
Phase 1 → 2 → 3 as listed in `docs/01-scope.md`. Ship each module end-to-end (DB → server action → UI → RLS test as each role) before the next.

## Open questions to ask the owner before finalizing
- Pieces per carton for 20 W / 35 W / 50 W bulbs (box print says 50 / 30 / 20; factory invoice implies 20 / 20 / 12).
- Store WhatsApp number.
- Whether the four proposed roles match how the team works.
