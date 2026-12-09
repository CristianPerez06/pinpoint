-- Refuse a signed-in request whose pass the database has not read
-- (recognise-session-after-idle, #315).
--
-- Each new connection the Data API opens answers its first request with
-- `auth.uid()` null, although the request carries a valid pass and runs as
-- `authenticated`. Waking from scale-to-zero opens many at once, so the first
-- visit after a quiet spell is where it shows, but it is not limited to that:
-- a connection opened under load does the same. Nothing errors. Row-level
-- security hides every row, refuses every insert, and `create_trip` and
-- `claim_trip_memberships` answered with their quiet null / 0, so a person with
-- trips was shown "Start a trip".
--
-- Checking from the app before sending cannot cover it: the check and the
-- request can land on different connections. So the database refuses instead.
-- Every place that asked `auth.uid()` asks `account_id()`, which raises
-- `PT503` when the request runs as `authenticated` and the id is still null.
-- The request fails and is rolled back whole; `@pinpoint/backend` sends it
-- again a second later, for up to ten seconds.
--
-- Raising only for `authenticated` keeps the old reason for the quiet answers:
-- no other role can execute these functions or reach these tables, so nothing
-- here is a way to ask the database questions without a pass.

-- The pre-check this change first tried, applied on `development` only.
drop function if exists public.current_account();

create or replace function public.account_id()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  id uuid := auth.uid();
begin
  if id is null and current_setting('role', true) = 'authenticated' then
    raise exception 'The database has not read this request''s pass yet.'
      using errcode = 'PT503',
            hint = 'Send the request again.';
  end if;
  return id;
end;
$$;

revoke all on function public.account_id() from public;
grant execute on function public.account_id() to authenticated;

-- Membership, which every policy resolves through ----------------------------

create or replace function public.is_trip_member(target_trip uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.trip_members m
     where m.trip_id = target_trip
       and m.user_id = public.account_id()
  );
$$;

create or replace function public.is_member_of_marker_trip(target_marker uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.markers mk
      join public.trip_members m on m.trip_id = mk.trip_id
     where mk.id = target_marker
       and m.user_id = public.account_id()
  );
$$;

create or replace function public.is_own_member(target_member uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.trip_members m
     where m.id = target_member
       and m.user_id = public.account_id()
  );
$$;

-- The one policy that read the id itself ------------------------------------

drop policy trip_members_update_own on public.trip_members;

create policy trip_members_update_own on public.trip_members
  for update to authenticated
  using (user_id = (select public.account_id()))
  with check (user_id = (select public.account_id()));

-- Claiming and creating -----------------------------------------------------

create or replace function public.claim_trip_memberships()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  claimed integer;
  caller uuid := public.account_id();
  caller_email text;
begin
  if caller is null then
    return 0;
  end if;

  caller_email := auth.jwt() ->> 'email';
  if caller_email is null or caller_email = '' then
    return 0;
  end if;

  update public.trip_members m
     set user_id = caller
   where m.user_id is null
     and lower(m.email) = lower(caller_email);

  get diagnostics claimed = row_count;
  return claimed;
end;
$$;

create or replace function public.create_trip(
  trip_name       text,
  member_name     text,
  trip_starts_on  date default null,
  trip_ends_on    date default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_trip_id  uuid;
  caller       uuid := public.account_id();
  caller_email text;
begin
  if caller is null then
    return null;
  end if;

  caller_email := auth.jwt() ->> 'email';
  if caller_email is null or caller_email = '' then
    return null;
  end if;

  insert into public.trips (name, starts_on, ends_on)
  values (btrim(trip_name), trip_starts_on, trip_ends_on)
  returning id into new_trip_id;

  -- `user_id` set here, as the baseline explains: membership resolves on it.
  insert into public.trip_members (trip_id, display_name, email, user_id)
  values (new_trip_id, btrim(member_name), caller_email, caller);

  return new_trip_id;
end;
$$;
