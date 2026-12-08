// Local development accounts only. They live in the local database built by
// db/local/rebuild.sh; nothing here touches the hosted project.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Client } = require('pg');

const DEV_PASSWORD = process.env.DEV_PASSWORD || 'target1234';
const users = [
  { phone: '+201000000001', name: 'مالك تجريبي', role: 'owner', driver: false },
  { phone: '+201000000002', name: 'محاسب تجريبي', role: 'accountant', driver: false },
  { phone: '+201000000003', name: 'أمين مخزن تجريبي', role: 'warehouse', driver: false },
  { phone: '+201000000004', name: 'مندوب تجريبي', role: 'driver', driver: true },
];

const c = new Client({
  connectionString: process.env.DATABASE_URL || 'postgres://postgres@127.0.0.1:5433/target',
});
await c.connect();
const van = (await c.query('select id from vans order by created_at limit 1')).rows[0];
for (const u of users) {
  let row = (await c.query('select id from auth.users where phone = $1', [u.phone])).rows[0];
  if (!row) {
    row = (await c.query(
      'insert into auth.users (id, phone) values (gen_random_uuid(), $1) returning id',
      [u.phone],
    )).rows[0];
  }
  await c.query(
    `insert into local_users (id, password_hash) values ($1, crypt($2, gen_salt('bf')))
     on conflict (id) do update set password_hash = crypt($2, gen_salt('bf'))`,
    [row.id, DEV_PASSWORD],
  );
  await c.query(
    `insert into profiles (id, full_name, phone, role, van_id, active) values ($1,$2,$3,$4,$5,true)
     on conflict (id) do update set full_name = excluded.full_name, phone = excluded.phone,
       role = excluded.role, van_id = excluded.van_id`,
    [row.id, u.name, u.phone, u.role, u.driver ? (van?.id ?? null) : null],
  );
}
console.log('dev users ready:', users.map((u) => u.phone + ' ' + u.role).join(' | '));
await c.end();
