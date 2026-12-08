// Create (or repair) app accounts on the hosted Supabase project.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
//   node scripts/create-account.mjs accounts.json
//
// accounts.json: [{"phone":"+201284959694","full_name":"أحمد أيمن","role":"owner",
//                  "password_file":"/tmp/pw-owner.txt"}]
// Use password_file rather than password: the password is written by a program,
// never printed, and handed to the vault afterwards with tools vault create
// --password-path (which deletes the file).
//
// No public sign-up exists, so accounts come from the admin API with the service
// role. The script is idempotent: an existing account for the same phone gets its
// password reset and its profile updated instead of a duplicate being created.
// Passwords live in that JSON file only; delete it after the run.
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const URL_ = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !KEY) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
  process.exit(1);
}
const file = process.argv[2];
if (!file) {
  console.error('usage: node scripts/create-account.mjs accounts.json');
  process.exit(1);
}

const DOMAIN = process.env.AUTH_EMAIL_DOMAIN || 'target.local';
/** +201012345678 -> 201012345678@target.local (see lib/env.ts). */
const authEmail = (phone) => phone.replace(/^\+/, '') + '@' + DOMAIN;

const accounts = JSON.parse(fs.readFileSync(file, 'utf8'));
const admin = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });

async function findUserByPhone(phone) {
  // The admin API pages; staff lists are small, so one page of 1000 is enough.
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw new Error('listUsers: ' + error.message);
  const email = authEmail(phone);
  return (data.users ?? []).find((u) => u.email === email || u.phone === phone.replace(/^\+/, '')) ?? null;
}

for (const a of accounts) {
  if (a.password_file && !a.password) {
    a.password = fs.readFileSync(a.password_file, 'utf8').trim();
  }
  if (!a.phone || !a.full_name || !a.role || !a.password) {
    console.error('skip: every account needs phone, full_name, role, password (or password_file)');
    continue;
  }
  if (a.password.length < 6) {
    console.error(`skip ${a.phone}: password shorter than 6 characters`);
    continue;
  }

  let user = await findUserByPhone(a.phone);
  if (user) {
    const { error } = await admin.auth.admin.updateUserById(user.id, {
      password: a.password,
      email: authEmail(a.phone),
      email_confirm: true,
      user_metadata: { full_name: a.full_name, phone: a.phone },
    });
    if (error) throw new Error(`updateUserById ${a.phone}: ` + error.message);
    console.log(`${a.phone}: existing account, password reset`);
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email: authEmail(a.phone),
      password: a.password,
      email_confirm: true,
      user_metadata: { full_name: a.full_name, phone: a.phone },
    });
    if (error || !data.user) throw new Error(`createUser ${a.phone}: ` + (error?.message || 'no user'));
    user = data.user;
    console.log(`${a.phone}: created`);
  }

  const { error: profileError } = await admin.from('profiles').upsert(
    {
      id: user.id,
      full_name: a.full_name,
      phone: a.phone,
      role: a.role,
      van_id: a.van_id ?? null,
      active: true,
    },
    { onConflict: 'id' },
  );
  if (profileError) throw new Error(`profile ${a.phone}: ` + profileError.message);
  console.log(`${a.phone}: profile ${a.role}`);
}
