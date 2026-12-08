-- LOCAL DEVELOPMENT ONLY — password functions behind the dev auth adapter.
-- These are the only functions in the local database that are SECURITY DEFINER
-- around auth.users; they exist so the app never handles a password hash.

create extension if not exists pgcrypto;

create or replace function public.local_login(p_phone text, p_password text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_hash text;
begin
  select lu.id, lu.password_hash into v_id, v_hash
    from local_users lu join auth.users u on u.id = lu.id
   where u.phone = p_phone;
  if v_id is null then return null; end if;
  if v_hash = crypt(p_password, v_hash) then return v_id; end if;
  return null;
end $$;
grant execute on function public.local_login(text, text) to anon, authenticated;

create or replace function public.local_create_user(
  p_phone text, p_password text, p_name text, p_role app_role, p_van uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into auth.users (id, phone) values (gen_random_uuid(), p_phone) returning id into v_id;
  insert into local_users (id, password_hash) values (v_id, crypt(p_password, gen_salt('bf')));
  insert into profiles (id, full_name, phone, role, van_id, active)
  values (v_id, p_name, p_phone, p_role, p_van, true);
  return v_id;
end $$;
grant execute on function public.local_create_user(text, text, text, app_role, uuid) to anon, authenticated;

create or replace function public.local_set_password(p_phone text, p_password text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update local_users set password_hash = crypt(p_password, gen_salt('bf'))
   where id = (select id from auth.users where phone = p_phone);
end $$;
grant execute on function public.local_set_password(text, text) to anon, authenticated;
