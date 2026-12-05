-- SOLO PARA PRUEBAS LOCALES: imita lo mínimo de Supabase (roles, auth.users, auth.uid()) en un Postgres desechable.
-- NO ejecutar en Supabase.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
                  (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
-- Privilegios por defecto como en Supabase: funciones ejecutables por anon/authenticated.
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
-- Usuarios SINTÉTICOS (no existen fuera de esta base desechable).
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'test_ana@example.invalid'),
  ('00000000-0000-4000-8000-00000000000b', 'test_beto@example.invalid');

-- Sesiones sintéticas de esta suite unitaria. La suite HTTP usa sesiones reales de Supabase Auth.
create table auth.sessions (id uuid primary key, user_id uuid not null references auth.users on delete cascade);
insert into auth.sessions (id, user_id) select id, id from auth.users;
create function auth.jwt() returns jsonb language sql stable as $$
  select jsonb_build_object('sub', auth.uid(), 'session_id', auth.uid())
$$;

-- Autoridad OWNER de producción (misma definición que geoarmy_owner_private.is_my_owner / public.ga_is_my_owner_v1, solo lectura en producción).
-- En esta base desechable son OWNER Ana, Beto y Cleo; Dani (…0d, creada en 07_candado.sql) NO lo es.
create schema geoarmy_owner_private;
create table geoarmy_owner_private.owner_account (profile_id uuid primary key);
insert into geoarmy_owner_private.owner_account values
  ('00000000-0000-4000-8000-00000000000a'), ('00000000-0000-4000-8000-00000000000b'), ('00000000-0000-4000-8000-00000000000c');
create function geoarmy_owner_private.is_my_owner() returns boolean language sql stable security definer set search_path = ''
  as $$ select auth.uid() is not null and exists(select 1 from geoarmy_owner_private.owner_account o where o.profile_id = auth.uid()) $$;
create function public.ga_is_my_owner_v1() returns boolean language sql stable set search_path = ''
  as $$ select geoarmy_owner_private.is_my_owner() $$;
revoke all on schema geoarmy_owner_private from public, anon, authenticated;
revoke all on function geoarmy_owner_private.is_my_owner() from public, anon, authenticated;
grant execute on function public.ga_is_my_owner_v1() to authenticated;
revoke execute on function public.ga_is_my_owner_v1() from anon, public;
