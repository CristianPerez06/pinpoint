-- Baseline for Neon (move-to-neon).
--
-- The thirteen Supabase migrations that built this schema, replayed in order so
-- that each keeps its own explanation. Two names differ from the originals,
-- because Neon names two things differently:
--
--   - People live in `neon_auth."user"`, not `auth.users`. `trip_members.user_id`
--     references it, and still nulls on delete.
--   - The role a request without a pass runs as is `anonymous`, not `anon`.
--
-- `auth.uid()` and `auth.jwt()` are Neon's, installed with its sign-in, and
-- answer as Supabase's did: the person's id as a UUID, and the pass's claims,
-- `email` among them.
--
-- Applied through Neon's SQL editor. There is no migration runner; a later
-- migration goes beside this one with a later timestamp. After applying one,
-- press "Refresh schema cache" on the branch's Data API page: until then the
-- Data API answers PGRST205 / PGRST202 for every table and function it has not
-- seen, which reads as a missing grant and is not one.

-- ===========================================================================
-- 20260803023541_initial_schema.sql
-- ===========================================================================

-- Trips, the people on them, and the places they save.
--
-- Every table here has row-level security enabled in this same migration, and
-- every policy resolves to trip membership. A table without RLS is readable in
-- full by anyone holding the publishable key, which is embedded in both shipped
-- client bundles — so "enable it later" is the same as "ship it open".

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.trips (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 120),
  archived   boolean not null default false,
  created_at timestamptz not null default now()
);

-- A member is a person on a trip. A user is an authenticated account.
--
-- `user_id` is nullable on purpose: a member exists before the person signs up,
-- and everything attributed to that person points here rather than at the
-- account. When the account arrives, this one column is filled in and no
-- attributed row changes.
--
-- `email` is the claim key — it is how a brand-new account finds the member row
-- that was seeded for it. See public.claim_trip_memberships() below.
create table public.trip_members (
  id           uuid primary key default gen_random_uuid(),
  trip_id      uuid not null references public.trips (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  email        text not null check (position('@' in email) > 1),
  user_id      uuid references neon_auth."user" (id) on delete set null,
  created_at   timestamptz not null default now()
);

create unique index trip_members_trip_email_key
  on public.trip_members (trip_id, lower(email));

create unique index trip_members_trip_user_key
  on public.trip_members (trip_id, user_id)
  where user_id is not null;

-- Cities belong to one trip and are never shared between trips. Two trips
-- visiting Kyoto get two rows; the duplicated name costs nothing and avoids
-- renames that reach across trips.
create table public.cities (
  id         uuid primary key default gen_random_uuid(),
  trip_id    uuid not null references public.trips (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now()
);

create unique index cities_trip_name_key
  on public.cities (trip_id, lower(name));

-- `type` is deliberately unconstrained text. The list of marker types lives in
-- @pinpoint/core and is validated on write by the shared schema, so adding a
-- type is a one-line code edit rather than a migration. The default is the
-- fallback type, so no marker can end up unrenderable.
--
-- `city_id` is null on delete rather than cascade: removing a city unassigns
-- its markers, it does not throw them away.
create table public.markers (
  id         uuid primary key default gen_random_uuid(),
  trip_id    uuid not null references public.trips (id) on delete cascade,
  city_id    uuid references public.cities (id) on delete set null,
  name       text not null check (char_length(name) between 1 and 200),
  note       text check (char_length(note) <= 2000),
  lng        double precision not null check (lng >= -180 and lng <= 180),
  lat        double precision not null check (lat >= -90 and lat <= 90),
  type       text not null default 'other',
  link       text check (char_length(link) <= 2000),
  price      numeric(10, 2) check (price >= 0),
  visited    boolean not null default false,
  created_at timestamptz not null default now()
);

create index markers_trip_id_idx on public.markers (trip_id);
create index markers_city_id_idx on public.markers (city_id);

-- Interest is per member. The absence of a row means undecided, which is a
-- different thing from a row saying `interested = false`.
--
-- `visited` is not here: it lives on the marker, shared by the whole trip,
-- because travelling companions visit a place together.
create table public.marker_interest (
  marker_id  uuid not null references public.markers (id) on delete cascade,
  member_id  uuid not null references public.trip_members (id) on delete cascade,
  interested boolean not null,
  updated_at timestamptz not null default now(),
  primary key (marker_id, member_id)
);

-- ---------------------------------------------------------------------------
-- Membership predicates
--
-- These are SECURITY DEFINER so they read trip_members with RLS bypassed.
-- Without that, the policy on trip_members would query trip_members and
-- recurse. Each is STABLE and sets an explicit search_path.
-- ---------------------------------------------------------------------------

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
       and m.user_id = auth.uid()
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
       and m.user_id = auth.uid()
  );
$$;

-- Is this member row the caller's own? Used to stop one traveller recording
-- interest on the other's behalf.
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
       and m.user_id = auth.uid()
  );
$$;

-- Link the caller's account to every unclaimed member row seeded for their
-- email address. Called once, right after sign-up.
--
-- SECURITY DEFINER because the caller is not yet a member of anything, so no
-- membership policy can let them reach the row. The email match is the
-- authorization: the account proves the address, the seeded row names it.
create or replace function public.claim_trip_memberships()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  claimed integer;
  caller_email text;
begin
  if auth.uid() is null then
    return 0;
  end if;

  caller_email := auth.jwt() ->> 'email';
  if caller_email is null or caller_email = '' then
    return 0;
  end if;

  update public.trip_members m
     set user_id = auth.uid()
   where m.user_id is null
     and lower(m.email) = lower(caller_email);

  get diagnostics claimed = row_count;
  return claimed;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.trips           enable row level security;
alter table public.trip_members    enable row level security;
alter table public.cities          enable row level security;
alter table public.markers         enable row level security;
alter table public.marker_interest enable row level security;

-- trips ---------------------------------------------------------------------
--
-- No insert or delete policy: nothing in the product creates or removes a trip
-- yet, and an insert policy cannot resolve to membership for a trip that has no
-- members. Trips are seeded. When creating a trip becomes a real flow it needs
-- its own decision (most likely: insert allowed, with a trigger adding the
-- creator as the first member) rather than a policy loosened in passing.

create policy trips_select_member on public.trips
  for select to authenticated
  using (public.is_trip_member(id));

create policy trips_update_member on public.trips
  for update to authenticated
  using (public.is_trip_member(id))
  with check (public.is_trip_member(id));

-- trip_members --------------------------------------------------------------

create policy trip_members_select_member on public.trip_members
  for select to authenticated
  using (public.is_trip_member(trip_id));

-- A member may edit their own row (their display name). Claiming an unclaimed
-- row goes through claim_trip_memberships(), not through this policy.
create policy trip_members_update_own on public.trip_members
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- cities --------------------------------------------------------------------

create policy cities_select_member on public.cities
  for select to authenticated
  using (public.is_trip_member(trip_id));

create policy cities_insert_member on public.cities
  for insert to authenticated
  with check (public.is_trip_member(trip_id));

create policy cities_update_member on public.cities
  for update to authenticated
  using (public.is_trip_member(trip_id))
  with check (public.is_trip_member(trip_id));

create policy cities_delete_member on public.cities
  for delete to authenticated
  using (public.is_trip_member(trip_id));

-- markers -------------------------------------------------------------------

create policy markers_select_member on public.markers
  for select to authenticated
  using (public.is_trip_member(trip_id));

create policy markers_insert_member on public.markers
  for insert to authenticated
  with check (public.is_trip_member(trip_id));

create policy markers_update_member on public.markers
  for update to authenticated
  using (public.is_trip_member(trip_id))
  with check (public.is_trip_member(trip_id));

create policy markers_delete_member on public.markers
  for delete to authenticated
  using (public.is_trip_member(trip_id));

-- marker_interest -----------------------------------------------------------
--
-- Readable by everyone on the trip — seeing who wants to go is the point.
-- Writable only for your own member row.

create policy marker_interest_select_member on public.marker_interest
  for select to authenticated
  using (public.is_member_of_marker_trip(marker_id));

create policy marker_interest_insert_own on public.marker_interest
  for insert to authenticated
  with check (
    public.is_member_of_marker_trip(marker_id)
    and public.is_own_member(member_id)
  );

create policy marker_interest_update_own on public.marker_interest
  for update to authenticated
  using (public.is_own_member(member_id))
  with check (public.is_own_member(member_id));

create policy marker_interest_delete_own on public.marker_interest
  for delete to authenticated
  using (public.is_own_member(member_id));

-- ===========================================================================
-- 20260810120000_city_currency_and_city_trip_integrity.sql
-- ===========================================================================

-- A city declares the currency of the prices filed under it, and a marker's
-- city must belong to the marker's own trip.
--
-- Both exist because this is the first change that writes a city reference from
-- a client. Until now every marker was written by a seed migration that could
-- not get it wrong.

-- ---------------------------------------------------------------------------
-- A marker's city belongs to the same trip as the marker
-- ---------------------------------------------------------------------------
--
-- Nothing enforced this before. The foreign key required only that the city
-- exist, and row-level security resolves to `trip_id` without ever consulting
-- `city_id` — so a member of trip A could file one of their markers under a
-- city belonging to trip B, and every policy in the schema would agree it was
-- fine. Trip membership is the single authorization boundary in this product,
-- and that arrangement puts one row on two sides of it.
--
-- Verified empty before writing this: no existing marker references another
-- trip's city. Were that untrue the constraint below would refuse to be created
-- rather than silently accept the rows.

-- The target of a composite foreign key must itself be unique. `id` is already
-- the primary key, so this adds no real constraint on the data — it exists to
-- give the reference below something to point at.
alter table public.cities
  add constraint cities_id_trip_key unique (id, trip_id);

alter table public.markers
  drop constraint markers_city_id_fkey;

-- Note `set null (city_id)` rather than a bare `set null`.
--
-- A bare `on delete set null` nulls EVERY referencing column, which here means
-- `trip_id` as well — and `markers.trip_id` is `not null`. Deleting a city that
-- still held markers would therefore have failed outright, contradicting the
-- rule that removing a city unassigns its markers rather than throwing them
-- away. The column list, available since Postgres 15, is what keeps that rule
-- true; this database is 17.
alter table public.markers
  add constraint markers_city_id_fkey
    foreign key (city_id, trip_id)
    references public.cities (id, trip_id)
    on delete set null (city_id);

-- ---------------------------------------------------------------------------
-- A city declares its currency
-- ---------------------------------------------------------------------------
--
-- `price` has been a bare number since the schema was written, which is correct
-- for exactly one trip and wrong for the second.
--
-- The currency sits on the city rather than on the trip so that one trip can
-- cross a border — Japan and Korea in one wishlist — and on the city rather than
-- on each marker so that it is stated once instead of on all sixty places.
--
-- Nullable, and deliberately left null here. A marker whose city declares no
-- currency shows a bare amount: no currency is assumed and none is inherited
-- from anywhere else, because a price shown in the wrong currency is worse than
-- a price shown in none — it looks correct.
--
-- An ISO 4217 alphabetic code. The check is shape only; validating against the
-- real list would mean carrying that list in a migration and revising it by
-- migration whenever it changed.
alter table public.cities
  add column currency text check (currency ~ '^[A-Z]{3}$');

-- ===========================================================================
-- 20260820120000_marker_updated_at.sql
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- A marker records when it was last changed.
--
-- Two people editing the same place at once is the ordinary case for this
-- product rather than an edge one, and until now the later save won and nothing
-- told either person. The one whose work vanished never found out; the one who
-- overwrote it never knew they had. There was no value to compare against, so
-- the application could not have detected it even if it had wanted to.
--
-- This is the first migration since the initial schema, and deliberately so:
-- the change before this one stated that finding itself writing a migration
-- would mean something had been misunderstood. Here the migration is the point.
-- ---------------------------------------------------------------------------

alter table public.markers
  add column updated_at timestamptz not null default now();

-- Existing rows get their creation time rather than the moment of this
-- migration. It is the more truthful answer — nothing has modified them since
-- they were written — and it keeps the column meaningful on a trip that
-- predates it.
update public.markers set updated_at = created_at;

-- ---------------------------------------------------------------------------
-- Maintained here, not by whoever writes.
--
-- A value the caller supplies is a value the caller can forget, reuse, or
-- fabricate — and the guarantee built on it is only worth having if it holds
-- for every writer rather than for the ones that remembered. That is the same
-- argument that puts row-level security in the database instead of in the
-- interface.
--
-- `before update` rather than `after`: the new row is still being assembled, so
-- assigning to NEW is what gets stored. An `after` trigger would need a second
-- update statement, which would fire this trigger again.
-- ---------------------------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger markers_touch_updated_at
  before update on public.markers
  for each row
  execute function public.touch_updated_at();

-- Note what this deliberately does not exclude. Marking a place visited bumps
-- `updated_at` too, so it can invalidate somebody's concurrent edit of the same
-- marker's name. That is over-eager and it is the right way to be wrong: a
-- spurious conflict costs one retry, while a missed one silently destroys work.

-- ===========================================================================
-- 20260821120000_create_trip_and_invite.sql
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Making a trip, and inviting somebody to it.
--
-- Until now the product could not gain a trip or a person. There was exactly
-- one trip, inserted by a migration, and its two members were inserted by the
-- same one — so the application had no way to reach a user who was not already
-- in the database.
--
-- The initial schema left this open deliberately and said why:
--
--   No insert or delete policy: nothing in the product creates or removes a
--   trip yet, and an insert policy cannot resolve to membership for a trip that
--   has no members. […] When creating a trip becomes a real flow it needs its
--   own decision (most likely: insert allowed, with a trigger adding the
--   creator as the first member) rather than a policy loosened in passing.
--
-- This is that decision, and it is not the trigger that comment guessed at.
-- ---------------------------------------------------------------------------


-- ---------------------------------------------------------------------------
-- Creating a trip
--
-- WHY A FUNCTION AND NOT A POLICY
--
-- A trigger cannot do it. The creator's membership needs a display name, and a
-- trigger on `trips` sees the trip's own columns and `auth.jwt()` — a name the
-- person chose is in neither. Deriving one from the email's local part is how a
-- member list ends up reading `cristian.ap84`, which is a name nobody chose and
-- there is no later moment that asks.
--
-- Two client statements cannot do it either, and the reason is the one that
-- left this open in the first place. `insert into trips` needs a policy that
-- cannot resolve to membership, because the membership does not exist yet; and
-- the membership's own insert policy checks `is_trip_member(trip_id)`, which is
-- false until that insert has already happened. Even with both somehow written,
-- a failure between them leaves a trip with no members: unreachable by every
-- select policy in this schema, and impossible to remove, because there is no
-- delete policy either. An orphan nobody can see or clean up.
--
-- So both rows are written here, in one statement block, and `trips` gets no
-- insert policy at all. That is the difference between loosening a rule and
-- declining to state one: creation is expressible only through this function,
-- and "a trip always has at least one member" is therefore structural rather
-- than something every caller has to remember.
--
-- SECURITY DEFINER, with the same care as `claim_trip_memberships()`. The
-- account is taken from the verified session and never from an argument, so
-- there is nothing a caller can pass to create a trip as somebody else. An
-- explicit `search_path` keeps the body resolving to the tables it names.
-- ---------------------------------------------------------------------------

create or replace function public.create_trip(
  trip_name   text,
  member_name text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_trip_id  uuid;
  caller_email text;
begin
  -- No session is not an error worth describing. Returning null rather than
  -- raising keeps this from being a way to ask the database questions: every
  -- unauthenticated call looks identical regardless of what was passed.
  if auth.uid() is null then
    return null;
  end if;

  caller_email := auth.jwt() ->> 'email';
  if caller_email is null or caller_email = '' then
    return null;
  end if;

  -- The column constraints are the validation. Trimming here means a name of
  -- spaces is refused by the check rather than stored as whitespace.
  insert into public.trips (name)
  values (btrim(trip_name))
  returning id into new_trip_id;

  -- `user_id` is set here, and leaving it out was a real defect caught by the
  -- probe that verifies this function.
  --
  -- Membership resolves through `is_trip_member`, which matches on `user_id` and
  -- not on the address. A creator whose row carried only an email would be a
  -- member the database could not recognise: every select policy would refuse
  -- them their own trip, and it would stay invisible until they signed out and
  -- back in, at which point `claim_trip_memberships()` would match the address
  -- and link the row. Creating something and not being able to see it is a poor
  -- way to learn that.
  --
  -- The address is recorded as well, and still matters. It is what a second
  -- account would claim this row by, and it keeps the creator's membership the
  -- same shape as an invited one.
  insert into public.trip_members (trip_id, display_name, email, user_id)
  values (new_trip_id, btrim(member_name), caller_email, auth.uid());

  return new_trip_id;
end;
$$;

-- The function is the route in. Nothing else should be able to call it as a
-- bare table write, and `authenticated` is the only role the applications use.
revoke all on function public.create_trip(text, text) from public;
grant execute on function public.create_trip(text, text) to authenticated;


-- ---------------------------------------------------------------------------
-- Inviting somebody
--
-- An invitation is one row: a display name and an email address, with no
-- account attached. `claim_trip_memberships()` links it on the invited person's
-- next successful authentication — not only at sign-up — so being invited
-- before signing up and being invited long afterwards both work with no branch.
--
-- Nothing is sent. The address is the claim key, and delivery is out of band:
-- whoever invites tells them. That is a real limitation with a real failure
-- mode — a mistyped address produces an invitation nobody can claim, and two
-- screens that each look correct — which is why both applications now show
-- which members have not joined yet, and at what address. The database cannot
-- fix a typo; it can only make sure the person who can fix it is looking at it.
--
-- This policy does not recurse, and that is not luck: `is_trip_member` is
-- SECURITY DEFINER precisely so that a policy on `trip_members` can consult
-- `trip_members` without re-entering its own policy.
-- ---------------------------------------------------------------------------

create policy trip_members_insert_member on public.trip_members
  for insert to authenticated
  with check (public.is_trip_member(trip_id));

-- Note what is still absent, and deliberately.
--
-- `trips` has no insert policy: creation goes through create_trip() above.
--
-- Neither table has a delete policy. Removing a trip is settled as archiving
-- rather than deleting, and is a later change; removing a member would cascade
-- their recorded interest away, silently changing what the trip's filters match
-- for everybody else. Neither is a gap to be filled in passing.
--
-- (Since amended in 20260921120000_revoke_unclaimed_invitation.sql, which adds
-- a delete policy on trip_members for the one case this paragraph does not
-- reach: a membership `user_id is null`, which no account has claimed and which
-- therefore has no recorded interest to cascade. The reasoning above is
-- unchanged and still governs a membership that has been claimed.)

-- ===========================================================================
-- 20260915120000_trip_and_marker_dates.sql
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- A trip runs between two dates, and a place is planned for one of them.
--
-- Places have been grouped by city since the initial schema, which answers
-- *where*. Nothing answered *when*. These three columns are the whole of it:
-- days are a second grouping standing beside cities rather than a level
-- underneath them, so a place can be filed under Kyōto and planned for a
-- Thursday without either deciding the other.
--
-- Every column here is nullable and constrains nothing. A trip with no dates is
-- an ordinary trip — most are created before the dates are known — and a place
-- with no date is one whose day has not been decided, which is a resting state
-- and not a gap to fill.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- `date`, not `timestamptz`, and this is the load-bearing decision.
--
-- A timestamp is an instant, and an instant is a different calendar day
-- depending on where it is read. A place dated Thursday while planning at home
-- would come back as Wednesday once somebody is standing in Kyōto — on the
-- phone, in the street, at the exact moment this product is supposed to be
-- worth trusting. A `date` has no zone to convert and so cannot drift.
--
-- Every other time column in this schema is `timestamptz` and correctly so:
-- `created_at` and `updated_at` record moments things happened. These record
-- days somebody chose. The two are not the same kind of value and the types
-- say which is which.
-- ---------------------------------------------------------------------------

alter table public.trips
  add column starts_on date,
  add column ends_on   date;

-- Either date may be absent independently of the other — a trip whose start is
-- known and whose return is not is an ordinary thing to hold. The constraint
-- therefore only has an opinion when both are present.
alter table public.trips
  add constraint trips_dates_ordered
  check (starts_on is null or ends_on is null or ends_on >= starts_on);

alter table public.markers
  add column planned_on date;

-- Deliberately unconstrained against the trip's own dates. A place dated a day
-- either side of the trip is somebody's decision, not an error, and refusing it
-- here would mean that shifting a trip by a day silently invalidated rows that
-- were already correct. `trips.starts_on` says roughly when the trip is; it is
-- not a boundary, and nothing in this schema treats it as one.

-- No policy changes. Row-level security on both tables already resolves to trip
-- membership through `trip_id`, and a date column does not change who a row
-- belongs to — a member who could read a marker can read its date, and one who
-- could not still reads no rows at all.

-- No trigger changes either. `markers_touch_updated_at` fires `before update`
-- for each row without naming columns, so changing which day a place is planned
-- for bumps `updated_at` like any other edit. That is what makes a date change
-- subject to the same stale-read refusal as every other change to a place.

-- ---------------------------------------------------------------------------
-- Creating a trip has to be able to carry its dates.
--
-- `create_trip` is the only route by which a trip row can be written — `trips`
-- has no insert policy at all, because the membership an insert policy would
-- resolve to is the one being created. So a trip created with dates has to
-- carry them through this function; the alternative is creating the trip and
-- then patching it, which is two writes where the whole point of this function
-- is that there is one.
--
-- Dropped and recreated rather than replaced. `create or replace function` with
-- a different parameter list creates an *overload*: the two-argument version
-- would still be there, `rpc('create_trip', …)` would have two candidates, and
-- which one answered would depend on how the arguments were named. Dropping
-- first is what makes this a replacement rather than an addition.
--
-- Dropping also drops the grants, so they are stated again below against the
-- new signature. Forgetting that half is how a function ends up existing and
-- being unexecutable by the only role that calls it.
-- ---------------------------------------------------------------------------

drop function public.create_trip(text, text);

create function public.create_trip(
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
  caller_email text;
begin
  -- No session is not an error worth describing. Returning null rather than
  -- raising keeps this from being a way to ask the database questions: every
  -- unauthenticated call looks identical regardless of what was passed.
  if auth.uid() is null then
    return null;
  end if;

  caller_email := auth.jwt() ->> 'email';
  if caller_email is null or caller_email = '' then
    return null;
  end if;

  -- The column constraints are the validation, dates included: a reversed pair
  -- is refused by `trips_dates_ordered` rather than being quietly swapped. Both
  -- default to null, so every existing caller creates a dateless trip exactly
  -- as it did before.
  insert into public.trips (name, starts_on, ends_on)
  values (btrim(trip_name), trip_starts_on, trip_ends_on)
  returning id into new_trip_id;

  -- `user_id` is set here, and leaving it out was a real defect caught by the
  -- probe that verifies this function.
  --
  -- Membership resolves through `is_trip_member`, which matches on `user_id` and
  -- not on the address. A creator whose row carried only an email would be a
  -- member the database could not recognise: every select policy would refuse
  -- them their own trip, and it would stay invisible until they signed out and
  -- back in, at which point `claim_trip_memberships()` would match the address
  -- and link the row. Creating something and not being able to see it is a poor
  -- way to learn that.
  --
  -- The address is recorded as well, and still matters. It is what a second
  -- account would claim this row by, and it keeps the creator's membership the
  -- same shape as an invited one.
  insert into public.trip_members (trip_id, display_name, email, user_id)
  values (new_trip_id, btrim(member_name), caller_email, auth.uid());

  return new_trip_id;
end;
$$;

revoke all on function public.create_trip(text, text, date, date) from public;
grant execute on function public.create_trip(text, text, date, date) to authenticated;

-- ===========================================================================
-- 20260918120000_usd_prices.sql
-- ===========================================================================

-- Every price is in US dollars, and cities no longer declare a currency (#175).
--
-- A price used to be read in the currency of the city its marker was filed
-- under. That is reversed: one fixed currency is simpler to enter and to read,
-- and a trip crossing a border is not worth an extra step on every city.
--
-- A free place is a price of 0. No column is added for it — 0 and free are one
-- value, and storing them twice would only give them a way to disagree.

-- ---------------------------------------------------------------------------
-- Every stored price is cleared
-- ---------------------------------------------------------------------------
--
-- Before the currency goes, because every amount here was typed in whatever
-- its city declared: 5000 under a city set to ARS would otherwise read as
-- USD 5000, and a price shown in the wrong currency looks correct. Zeros are
-- cleared too, so nothing turns into `Free` that nobody chose. Decided not to
-- keep a copy.
--
-- Left to fire `markers_touch_updated_at`. The price did change, so a form
-- somebody has open on one of these places is told so rather than saving the
-- old amount back over the clear.
update public.markers set price = null where price is not null;

-- ---------------------------------------------------------------------------
-- A city is only a name
-- ---------------------------------------------------------------------------
alter table public.cities drop column currency;

-- ===========================================================================
-- 20260919120000_marker_opening_hours.sql
-- ===========================================================================

-- A place records which days it is open and at what hours (#176).
--
-- One nullable column. Null means nobody has entered the hours, which is the
-- resting state of every place saved before this and of most places after it —
-- and it is never the same thing as "closed", which is why there is no value
-- that means "closed all week".

-- ---------------------------------------------------------------------------
-- Keyed by day, and stored per day
-- ---------------------------------------------------------------------------
--
-- `{ "tue": [["12:00","15:00"],["19:00","23:00"]], "sat": [["10:00","14:00"]] }`
--
-- Only open days are keys; a day that is not a key is closed. The form offers
-- "usual hours" plus "different on some days", but that is a way of entering
-- a week, not a fact about one, so it is derived when the form opens rather
-- than stored — and a later question like "is this place open on the day it is
-- planned for" reads one key rather than resolving an exception.
--
-- A column rather than a table of ranges: a place is saved in one write, and
-- the stale-read check on `updated_at` covers one row. Ranges in their own
-- table would make a save several writes that the check cannot see as one.
--
-- The database checks only the shape it can check cheaply: an object with at
-- least one day in it. The rules on the ranges themselves — to the minute, at
-- most two, in order, only the second crossing midnight, equal times meaning
-- all day — live in one schema in `@pinpoint/core`, which is what both
-- applications and the data layer validate through before writing. Restating
-- them here would be a second copy to keep in step with the first.
alter table public.markers
  add column hours jsonb;

alter table public.markers
  add constraint markers_hours_is_a_week
  check (
    hours is null
    or (jsonb_typeof(hours) = 'object' and hours <> '{}'::jsonb)
  );

-- No policy changes: row-level security on markers resolves through `trip_id`,
-- and a new column does not change who a row belongs to. No trigger changes:
-- `markers_touch_updated_at` fires on every update, so a change of hours is
-- subject to the same stale-read refusal as any other change to a place.

-- ===========================================================================
-- 20260919180000_city_second_currency.sql
-- ===========================================================================

-- A city may carry a second currency, and its places a price in it (#186).
--
-- Every price stays in US dollars (#183). This adds a second, optional amount
-- beside it: the price as it was seen on a menu or at a ticket booth, in the
-- currency of the city the place is filed under. Nothing is converted, and
-- nothing that exists today changes — every new column starts null.

-- ---------------------------------------------------------------------------
-- The city's currency
-- ---------------------------------------------------------------------------
--
-- A three-letter code, or null for a city with none. The database checks the
-- shape only. Whether a code is a real currency is decided by the list the
-- applications offer, so retiring or adding one never needs a migration.
--
-- Never USD: every place already has a price in US dollars, and a second box
-- for the same currency would be two answers to one question.
alter table public.cities
  add column currency text;

alter table public.cities
  add constraint cities_currency_is_a_code
  check (currency is null or (currency ~ '^[A-Z]{3}$' and currency <> 'USD'));

-- ---------------------------------------------------------------------------
-- The place's local price, with the currency it was typed in
-- ---------------------------------------------------------------------------
--
-- The code is stored beside the amount rather than implied by the city. With
-- the amount alone, a form opened on a Tokyo place, refiled to Seoul and saved
-- with the old number would write 3800 into a won city, and nothing could tell
-- that it had been yen. With the code beside it, a mismatch is detectable, and
-- the trigger below clears it.
--
-- Greater than zero: a place whose only cost is 0 in any currency is free, and
-- free is `price = 0` (#183). There is no `JPY 0`.
alter table public.markers
  add column local_price numeric(10, 2),
  add column local_currency text;

alter table public.markers
  add constraint markers_local_price_is_positive
  check (local_price is null or local_price > 0);

alter table public.markers
  add constraint markers_local_price_has_a_currency
  check ((local_price is null) = (local_currency is null));

-- ---------------------------------------------------------------------------
-- A local price only ever sits under its own currency
-- ---------------------------------------------------------------------------
--
-- Cleared rather than refused, because two of the paths that reach this cannot
-- be refused: removing a city arrives here through the foreign key's
-- `on delete set null (city_id)`, and changing a city's currency arrives
-- through the trigger on `cities` below. A client write that mismatches is a
-- stale form, and that save is already refused by `updated_at`.
--
-- `security definer` so the city's currency is read as it is, whatever the
-- caller can see. It reads one column of the one city this row names, and only
-- ever decides this row.
create or replace function public.markers_local_price_fits_city()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  city_currency text;
begin
  if new.local_price is null and new.local_currency is null then
    return new;
  end if;

  if new.city_id is not null then
    select c.currency into city_currency
    from public.cities c
    where c.id = new.city_id;
  end if;

  if new.price = 0
    or city_currency is null
    or new.local_currency is distinct from city_currency
  then
    new.local_price := null;
    new.local_currency := null;
  end if;

  return new;
end;
$$;

create trigger markers_local_price_fits_city
  before insert or update on public.markers
  for each row
  execute function public.markers_local_price_fits_city();

-- Changing or removing a city's currency clears the local prices typed in the
-- old one. A yen amount is never relabelled as won.
--
-- Written as an update so it goes through the trigger above and through
-- `markers_touch_updated_at`: a form someone has open on one of those places is
-- told the place changed, rather than saving the old amount back.
create or replace function public.cities_currency_clears_local_prices()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.markers m
  set local_price = null, local_currency = null
  where m.city_id = new.id
    and m.local_currency is not null
    and m.local_currency is distinct from new.currency;

  return null;
end;
$$;

create trigger cities_currency_clears_local_prices
  after update of currency on public.cities
  for each row
  when (old.currency is distinct from new.currency)
  execute function public.cities_currency_clears_local_prices();

-- No policy changes: row-level security resolves through `trip_id` on both
-- tables, and new columns do not change who a row belongs to.

-- ===========================================================================
-- 20260921120000_data_api_grants.sql
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- The applications are allowed to address the tables.
--
-- Row-level security decides which rows an account may see. It does not decide
-- whether the account may address the table at all — that is a separate
-- privilege, granted per role — and until this migration no file in this
-- repository granted one. All five tables were protected and reachable by
-- nobody.
--
-- The hosted database did not notice, because it was created while Supabase
-- still granted every new table in `public` to `authenticated` automatically.
-- That grant is real and it is still there; it just exists in one database and
-- in no file, which is the same as not being written down. Replaying these
-- migrations into an empty database produced something no application could
-- read: `permission denied for table trips`, on the first query.
--
-- Supabase stopped issuing that grant for tables created from 30 October 2026.
-- Nothing already in the hosted database loses anything — the change governs
-- objects created after it — so there is no deadline and nothing breaks for
-- anyone using the product. What it means is that the next table added by a
-- migration is reachable by nobody until something grants it, in the hosted
-- database as well as on a laptop.
--
-- Running this against the hosted database asks for privileges it already
-- holds, which changes nothing. Everywhere else it is the fix.
--
-- There is deliberately no `alter default privileges` here. A standing rule
-- covering tables not yet created is the exact mechanism that produced this:
-- a fact about what the database permits, living in the database and in no
-- file. It would also invert the failure. Today a table whose migration forgot
-- its grant is unreachable — loud, immediate, and safe. Under a default, a
-- table whose migration forgot `enable row level security` would be readable in
-- full by every signed-in account from the moment it existed, which is the
-- failure this schema is built to make impossible. `pnpm check:tables` enforces
-- the per-table form.
-- ---------------------------------------------------------------------------

-- Each grant names exactly the operations that table has policies for, so that
-- the grant reads as a summary of the table and a mismatched pair is visible.
-- Granting all four everywhere would be equally safe — a grant without a policy
-- permits nothing, the policy still refuses — but it would say a member may
-- delete a trip when nothing allows it, and the next reader would have to go
-- and check the policies to find out the grant meant nothing.

-- `select` and `update` only. Trips are created through public.create_trip(),
-- which runs as its definer and so needs nothing from the caller — that is why
-- there is no insert policy on this table and no insert privilege here. There
-- is no delete policy either: a trip is archived, not deleted.
grant select, update on public.trips to authenticated;

-- No delete: taking somebody off a trip is not built, and there is no policy
-- for it. Insert is the invitation path, added in
-- 20260821120000_create_trip_and_invite.sql.
grant select, insert, update on public.trip_members to authenticated;

grant select, insert, update, delete on public.cities to authenticated;
grant select, insert, update, delete on public.markers to authenticated;
grant select, insert, update, delete on public.marker_interest to authenticated;

-- ---------------------------------------------------------------------------
-- And `anon` is granted nothing, stated rather than left to be inferred.
--
-- Nothing in this product is readable without a session: every policy in the
-- schema is written `to authenticated`, and both applications establish a
-- session before they read anything. So the correct privilege for the
-- unauthenticated role is none.
--
-- Saying so costs five lines and answers a question the next reader would
-- otherwise have to decide was deliberate. Unmentioned and decided look
-- identical in a schema.
--
-- These are `revoke` rather than an absence because the hosted database was
-- created when Supabase granted `anon` alongside `authenticated`, so there the
-- absence has to be made true rather than merely described. On a database built
-- from these migrations they are no-ops.
-- ---------------------------------------------------------------------------

revoke all on public.trips from anonymous;
revoke all on public.trip_members from anonymous;
revoke all on public.cities from anonymous;
revoke all on public.markers from anonymous;
revoke all on public.marker_interest from anonymous;

-- ===========================================================================
-- 20260921140000_revoke_unclaimed_invitation.sql
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Taking back an invitation nobody can claim.
--
-- Nothing is sent when somebody is invited. The address is the claim key, so an
-- address typed wrongly produces a membership no account will ever match,
-- sitting in the People list beside the person it was meant for. Both
-- applications already show that this has happened and at what address — the
-- note at the end of create_trip_and_invite.sql says why:
--
--   The database cannot fix a typo; it can only make sure the person who can
--   fix it is looking at it.
--
-- They were looking at it and had nothing to fix it with. This is the fix, and
-- it is deliberately the narrowest one that is not a workaround.
--
-- WHY THIS IS NOT THE DELETE POLICY THAT WAS REFUSED
--
-- The same file declined to add one, for a reason that still stands:
--
--   removing a member would cascade their recorded interest away, silently
--   changing what the trip's filters match for everybody else.
--
-- That argument is about a membership an account has claimed. This policy
-- cannot touch one. `user_id is null` is the whole difference: nobody has ever
-- signed in as an unclaimed membership, so it cannot hold a marker_interest row
-- to cascade — marker_interest is the only table in this schema that points at
-- a member at all. Measured rather than assumed, on a rolled-back probe: with
-- two claimed members holding interest, deleting the unclaimed row left both
-- rows, every marker and every city untouched.
--
-- WHY A POLICY AND NOT A SECURITY DEFINER FUNCTION
--
-- `create_trip()` is a function because the membership an insert policy would
-- resolve to is the one being created, and because a policy cannot express
-- "unless this is the last member". Removing a member in general would need the
-- same shape for the same second reason.
--
-- This does not, and the reason is worth stating rather than leaving to be
-- rediscovered: **an unclaimed membership can never be a trip's last member.**
-- create_trip() writes the trip and the creator's claimed membership in one
-- block precisely so that "a trip always has at least one member" is structural,
-- and that member is claimed by construction. So the rule a policy cannot
-- express is a rule this write never needs, and what is left is an ordinary row
-- predicate.
--
-- `is_trip_member` is SECURITY DEFINER so a policy on trip_members may consult
-- trip_members without re-entering its own policy. That is what makes this a
-- one-liner, the same way it made the insert policy for inviting one.
-- ---------------------------------------------------------------------------

create policy trip_members_delete_unclaimed on public.trip_members
  for delete to authenticated
  using (user_id is null and public.is_trip_member(trip_id));

-- The grant that makes the policy above mean anything.
--
-- `20260921120000_data_api_grants.sql` granted `select, insert, update` on this
-- table and deliberately not `delete`, because at that moment nothing could
-- delete a membership. It also set the rule this line obeys: each grant names
-- exactly the operations that table has policies for, so the grant reads as a
-- summary of the table and a mismatched pair is visible.
--
-- The pair fails in opposite directions, which is why both are stated here in
-- one file rather than left to agree from two. A policy with no grant is not a
-- stricter policy — it is a dead one, refused before row-level security is ever
-- consulted, with `permission denied for table trip_members`, which reads as a
-- broken query rather than as a missing line.
grant delete on public.trip_members to authenticated;

-- Still absent, and still deliberately:
--
-- `trips` has no delete policy. Removing a trip is settled as archiving.
--
-- `trip_members` has no delete policy for a membership an account has claimed.
-- Removing a member who has joined would cascade their recorded interest away,
-- and what a trip's filters should then match is a product question nobody has
-- answered. Leaving a trip yourself is the same write seen from the other side
-- and is also unbuilt. Neither is a gap to be filled in passing.

-- ===========================================================================
-- 20260921160000_marker_planned_until.sql
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- A place can be planned for a run of days, not only for one.
--
-- The case that makes it obvious is somewhere you sleep: a hotel booked for
-- three nights belongs on each of those days, not only the one you check in.
-- Until now the only ways to say that were to date it to the first day and have
-- it vanish from the calendar for the rest of the stay, or to save the same
-- hotel three times — three pins on one point, three entries in every count,
-- and three rows to edit when the booking changes.
--
-- `planned_on` keeps its meaning exactly: the first day. This column is the
-- last one. A place with no `planned_until` is planned for one day, which is
-- every row already in this table — so there is nothing to backfill and the
-- product behaves identically for every place saved so far the moment this
-- column exists.
-- ---------------------------------------------------------------------------

-- `date`, for the reason the migration that added `planned_on` gives at length:
-- a timestamp is an instant, and an instant is a different calendar day
-- depending on where it is read. These are days somebody chose, not moments
-- things happened, and a `date` has no zone to convert and so cannot drift.
alter table public.markers
  add column planned_until date;

-- ---------------------------------------------------------------------------
-- Four rules, one constraint.
--
-- They are one statement about one pair of columns, so a reader asking whether
-- a pair is legal has one place to look rather than four.
--
--   * No end without a beginning. A last day with no `planned_on` describes a
--     run that starts nowhere, and nothing could place it on a calendar.
--
--   * Strictly after, not on or after. `>` is what keeps a single day from
--     having two representations: without it, "the 3rd" could be stored as
--     (3rd, null) or (3rd, 3rd), and every piece of code that reads a day would
--     have to handle both, for ever. The applications normalise an equal pair
--     to null before writing, so nobody meets this as a refusal — it is the
--     backstop for a caller the compiler never sees, which is the population
--     the defaults in `packages/core/src/marker.ts` are already written for.
--
--   * At most a year. These dates are typed by hand, so a slipped year turns a
--     three-night stay into a run of some thirty-six thousand days: one place
--     claiming every day of a century, which no calendar can draw and which
--     would make working out what is on today take as long as the trip. Nothing
--     anybody plans on a trip runs longer than a year, so this refuses typos and
--     nothing else.
--
-- The bound is stated *here* rather than guarded where the days are drawn, and
-- that is deliberate. A run silently shortened to fit would put the place on
-- some of its days and not others, with nothing on screen to say why — the
-- failure would read as the calendar losing rows. Refused at the source, it
-- reads as what it is: a date that cannot be right.
-- ---------------------------------------------------------------------------
alter table public.markers
  add constraint markers_planned_run_valid
  check (
    planned_until is null
    or (
      planned_on is not null
      and planned_until > planned_on
      and planned_until - planned_on <= 365
    )
  );

-- Deliberately unconstrained against the trip's own dates, exactly as
-- `planned_on` is. A run reaching a day either side of the trip is somebody's
-- decision, not an error, and refusing it here would mean that shifting a trip
-- by a day silently invalidated rows that were already correct.

-- No policy changes. Row-level security on `markers` already resolves to trip
-- membership through `trip_id`, and a second date column does not change who a
-- row belongs to — a member who could read a marker can read both its dates,
-- and one who could not still reads no rows at all.

-- No grant changes either. `markers` was granted by
-- `20260921120000_data_api_grants.sql`, and a grant is on the table rather than
-- on its columns, so a new column is reachable by whoever could already reach
-- the row. `pnpm check:tables` covers this.

-- No trigger changes. `markers_touch_updated_at` fires `before update` for each
-- row without naming columns, so changing a place's last day bumps `updated_at`
-- like any other edit — which is what makes it subject to the same stale-read
-- refusal as every other change to a place.

-- `create_trip` is untouched: it writes trips and memberships, not places.

-- ===========================================================================
-- 20261005120000_day_orders.sql
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- A day's places can be put in order.
--
-- Until now a day was a set of places listed by name. This gives each day of a
-- trip an order of its own: the one the people on the trip have dragged it into
-- in the calendar, which the map shows as numbered pins.
--
-- One row per (trip, day), holding that day's places as an ordered list of ids.
-- Not a column on `markers`, for two reasons that each decide it alone:
--
--   * A place planned for a run of days sits on every day of it, and has an
--     independent position on each. A hotel on the 3rd–6th is first on one day
--     and last on another; a single column cannot say that.
--
--   * Every update to a marker bumps `updated_at`, which is what refuses a save
--     made against a stale read. A position stored on the marker would make
--     every reorder invalidate whoever happens to be editing that place.
--
-- And a whole day is saved at once — one upsert of one row — which is what the
-- calendar does a second after the last change.
-- ---------------------------------------------------------------------------

create table public.day_orders (
  trip_id    uuid        not null references public.trips (id) on delete cascade,
  day        date        not null,
  -- No foreign key into `markers`: an array cannot carry one. Nothing depends
  -- on that. The applications order a day by these ids and ignore any that are
  -- not on the day, so an id left behind is harmless, and the trigger below
  -- removes them in the ordinary course of things.
  marker_ids uuid[]      not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (trip_id, day)
);

alter table public.day_orders enable row level security;

-- Membership, as every other table here. No delete policy: a day's row goes
-- with its trip, and an empty list is an ordinary state for a day to be in.
create policy day_orders_select_member on public.day_orders
  for select to authenticated
  using (public.is_trip_member(trip_id));

create policy day_orders_insert_member on public.day_orders
  for insert to authenticated
  with check (public.is_trip_member(trip_id));

create policy day_orders_update_member on public.day_orders
  for update to authenticated
  using (public.is_trip_member(trip_id))
  with check (public.is_trip_member(trip_id));

-- The grant is the other half of the pair (`pnpm check:tables`): policies say
-- which rows, the grant says whether the table can be addressed at all.
grant select, insert, update on public.day_orders to authenticated;
revoke all on public.day_orders from anonymous;

-- ---------------------------------------------------------------------------
-- Every day a place is planned for, as the applications read it.
--
-- `runOfDays` in `@pinpoint/core` is the other statement of this. The pair is
-- already held to the rules by `markers_planned_run_valid`, so this needs none
-- of the tolerance the reading side has.
-- ---------------------------------------------------------------------------
create function public.marker_run_days(planned_on date, planned_until date)
returns date[]
language sql
immutable
set search_path = public
as $$
  select coalesce(
    array_agg(day::date order by day),
    '{}'
  )
  from generate_series(
    planned_on,
    coalesce(planned_until, planned_on),
    interval '1 day'
  ) as day
  where planned_on is not null
$$;

-- ---------------------------------------------------------------------------
-- The database keeps every day's list complete.
--
-- A place that joins a day goes last on it; a place that leaves a day comes
-- off its list, which is what closes the gap. Done here rather than by the
-- applications for the reason `updated_at` is maintained here: it then holds
-- for every writer, including the place's own form, which knows nothing about
-- ordering and should not have to.
--
-- Runs as whoever saved the marker. They are a member of its trip — the marker
-- policies already established that — so the policies above admit the write.
-- ---------------------------------------------------------------------------
create function public.markers_keep_day_orders()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  left_trip   uuid;
  joined_trip uuid;
  left_days   date[] := '{}';
  joined_days date[] := '{}';
  each_day    date;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    left_trip := old.trip_id;
    left_days := public.marker_run_days(old.planned_on, old.planned_until);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    joined_trip := new.trip_id;
    joined_days := public.marker_run_days(new.planned_on, new.planned_until);
  end if;

  -- A day kept across the update is neither left nor joined: the place keeps
  -- its position there. Only when the trip itself is unchanged, though — the
  -- same date on another trip is another day.
  if tg_op = 'UPDATE' and left_trip = joined_trip then
    select coalesce(array_agg(d), '{}') into left_days
      from unnest(left_days) as d where d <> all (joined_days);
    select coalesce(array_agg(d), '{}') into joined_days
      from unnest(joined_days) as d
      where d <> all (public.marker_run_days(old.planned_on, old.planned_until));
  end if;

  foreach each_day in array left_days loop
    update public.day_orders
       set marker_ids = array_remove(marker_ids, old.id),
           updated_at = now()
     where trip_id = left_trip and day = each_day;
  end loop;

  -- Removed before appending, so a stale entry from a write this trigger never
  -- saw cannot leave the place listed twice.
  foreach each_day in array joined_days loop
    insert into public.day_orders (trip_id, day, marker_ids)
    values (joined_trip, each_day, array[new.id])
    on conflict (trip_id, day) do update
      set marker_ids = array_append(array_remove(day_orders.marker_ids, new.id), new.id),
          updated_at = now();
  end loop;

  return null;
end;
$$;

create trigger markers_keep_day_orders
  after insert or delete or update of planned_on, planned_until, trip_id
  on public.markers
  for each row
  execute function public.markers_keep_day_orders();

-- ---------------------------------------------------------------------------
-- Every day that already holds places starts with a list, in the order it was
-- shown in until now: by name, then by id.
--
-- `und-x-icu` is the root ICU collation, the closest Postgres has to the
-- `localeCompare` the applications sorted with. An unusual name may land a
-- place or two apart from where it was shown; it only affects the order a day
-- starts with, and every day can be dragged back.
-- ---------------------------------------------------------------------------
insert into public.day_orders (trip_id, day, marker_ids)
select m.trip_id,
       d.day,
       array_agg(m.id order by m.name collate "und-x-icu", m.id::text collate "C")
  from public.markers m
  cross join lateral unnest(public.marker_run_days(m.planned_on, m.planned_until)) as d (day)
 group by m.trip_id, d.day;

-- ===========================================================================
-- 20261005140000_day_orders_touch_updated_at.sql
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- A day's order records when it was last changed.
--
-- `day_orders.updated_at` was only ever written by its default and by the
-- trigger that keeps each list complete. Saving an order from the calendar is
-- an upsert that names neither, so the column went on claiming a day was last
-- changed whenever a place last joined or left it — earlier than it was.
--
-- Maintained here rather than by whoever writes, for the reason
-- `markers_touch_updated_at` gives: a value the caller supplies is a value the
-- caller can forget, and the calendar's save is exactly the caller that did.
-- `touch_updated_at()` is that migration's function, reused rather than
-- restated. `before update` covers the upsert too: a conflicting insert
-- resolves as an update and fires it.
-- ---------------------------------------------------------------------------
create trigger day_orders_touch_updated_at
  before update on public.day_orders
  for each row
  execute function public.touch_updated_at();
