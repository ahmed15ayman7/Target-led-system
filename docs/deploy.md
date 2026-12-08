# التشغيل والنشر (Deploy)

Everything the app needs is in this repo: `supabase/migrations/*.sql` is the schema
and the rules, `supabase/seed.sql` is the starting data, and the Next.js app talks
to Supabase through `@supabase/ssr` and Postgres functions.

## 1. Environment variables (Vercel)

| Name | Where it comes from | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project settings → API | `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | same page, `anon` key | safe in the browser, RLS is the boundary |
| `SUPABASE_SERVICE_ROLE_KEY` | same page, `service_role` key | **server only**, never `NEXT_PUBLIC_`. Used for creating users and nothing else |

The local development variables (`LOCAL_API_URL`, `LOCAL_JWT_SECRET`) must never be
set on a deployment. `lib/env.ts` refuses to run the local password adapter when it
sees `VERCEL`, `VERCEL_ENV` or `NODE_ENV=production`, so a deployment that is missing
the two Supabase variables fails loudly instead of quietly using the dev path.

## 1b. Vercel project settings

The project must have its **framework preset set to Next.js**. With the preset empty
the build still succeeds, but the app answers every request with 500
`MIDDLEWARE_INVOCATION_FAILED` because the middleware is not served correctly.

## 2. Database

Migrations are numbered and must be applied in order:

```
0001_init.sql                     schema, RLS, views, helper functions
0002_carton_counts.sql            20W = 50/carton, 35W = 30/carton (owner-confirmed)
0003_write_functions.sql          save_sale_invoice / save_purchase_invoice / save_transfer / save_van_day / save_quote
0004_next_doc_no.sql              next_doc_no() as SECURITY DEFINER (it was RLS-scoped, so two users could get the same number)
0005_disputed_receipts.sql        received_confirmed / received_qty + unconfirmed wholesale prices
0006_open_invoices_all.sql        open_invoices_all() for the credit and home screens
0007_price_history_and_receipts.sql  product_prices history + set_product_price / load_price_list / receive_invoice_lines
```

Apply them with the connection string from Supabase → Project settings → Database
(session pooler, port 5432, user `postgres.<ref>`). On the Target project the direct
host `db.<ref>.supabase.co` resolves to IPv6 only and is unreachable from many
networks; the working string is:

```
postgresql://postgres.kudxbqjspsyalbxrvehv@aws-1-eu-west-1.pooler.supabase.com:5432/postgres
```

(`aws-0-eu-west-1` answers "tenant not found"; `aws-1` is the one that serves this
project.)

```bash
for f in supabase/migrations/*.sql; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f" || break
done
```

`supabase/seed.sql` is for a **fresh** project only: it creates the 16 products, the
packaging, the three parties, and the two opening invoices. It writes the prototype
wholesale prices as **temporary** rows (`confirmed = false`) and books F-0001 as
**received-unknown** (`received_confirmed = false`), so nothing downstream presents
either as agreed. Do not re-run it over live data.

## 3. Accounts

There is no public sign-up. Create accounts with the service role:

```bash
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/create-account.mjs accounts.json
```

`accounts.json` holds `phone`, `full_name`, `role` (`owner` / `accountant` /
`warehouse` / `driver`), `van_id` for a driver, and either `password` or
`password_file`. The script is idempotent: an existing phone gets its password reset
and its profile updated. After the run, the owner can do everything else from
`/users`: add a user, change a role, reset a password, stop a user.

### How the mobile number becomes a login identity

Supabase's phone provider requires an SMS service. This business has no SMS account
and needs none, so the app uses the fallback that docs/03-roles-and-auth.md already
names: the user still types only his mobile number, and the server maps it to a
synthetic email identity.

```
01xxxxxxxxx  ->  +201012345678  ->  201012345678@target.local
```

`target.local` cannot be registered or receive mail (`.local` is reserved by RFC
6762), and accounts are only ever created server-side with sign-up disabled, so no
one can arrive with a colliding identity. The data model does not change: profiles
key off the phone and the auth user id, and RLS is untouched.

### Supabase Auth settings

| Setting | Value |
|---|---|
| Email provider | ON |
| Confirm email | OFF |
| Allow new users to sign up | OFF |
| Phone provider | OFF - no SMS service needed |

Accounts are created with the email already confirmed, so no message is ever sent.

## 4. Local development

```bash
bash db/local/rebuild.sh      # Postgres 16 + PostgREST + proxy, migrations, seed, dev users
node db/local/demo-data.mjs   # a few customers, a van load, two sales, an expense
node db/local/smoke.mjs       # 22 checks: login, sale RPC, derived stock, RLS per role
npm run dev
```

Dev accounts (password `target1234`): `+201000000001` owner, `...002` accountant,
`...003` warehouse, `...004` driver.

`db/local/proxy.mjs` maps `/rest/v1/*` onto PostgREST, because supabase-js always
calls that path. It exists so the app's client code is identical locally and in
production; it is never deployed.

## 5. What is data, not code

- **Wholesale prices** live in `product_prices` with an effective date and a
  `confirmed` flag. Load a new list with `load_price_list(jsonb)`; history stays.
- **Received quantities** live on `invoice_lines.received_qty` and only count
  towards stock once `receive_invoice_lines(jsonb)` confirms every line.
- Nothing in the app hard-codes a price, a limit or a phone number.
