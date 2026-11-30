-- ════════════════════════════════════════════════════════════════════
-- Grow Together Client Portal: complete database setup
-- Paste this whole file into Supabase → SQL Editor → New query → Run.
-- Run it ONCE on a new, empty project.
-- ════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ───────────── Clients ─────────────
create table if not exists public.gt_clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_person text,
  phone text,
  email text,
  city text,
  industry text,
  package text default 'Starter Growth',
  monthly_fee numeric(12,2) default 0,
  status text not null default 'Active' check (status in ('Lead','Onboarding','Active','Paused','Ended')),
  start_date date,
  renewal_date date,
  services text[] default '{}',
  assets_url text,
  notes text,
  created_at timestamptz not null default now()
);

-- ───────────── People & access ─────────────
create table if not exists public.gt_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'pending' check (role in ('admin','client','pending')),
  client_id uuid references public.gt_clients(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Admin adds an email here; whoever signs up with that email gets that role / client.
create table if not exists public.gt_invites (
  email text primary key,
  role text not null check (role in ('admin','client')),
  client_id uuid references public.gt_clients(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (role = 'admin' or client_id is not null)
);

-- ───────────── Work ─────────────
create table if not exists public.gt_projects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.gt_clients(id) on delete cascade,
  service text not null,
  title text not null,
  status text not null default 'Not started' check (status in ('Not started','In progress','Waiting on client','On hold','Completed')),
  progress int not null default 0 check (progress between 0 and 100),
  start_date date,
  due_date date,
  scope text,
  created_at timestamptz not null default now()
);

create table if not exists public.gt_tasks (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.gt_clients(id) on delete cascade,
  project_id uuid references public.gt_projects(id) on delete set null,
  title text not null,
  status text not null default 'To do' check (status in ('To do','In progress','Waiting on client','Done')),
  priority text not null default 'Medium' check (priority in ('High','Medium','Low')),
  due_date date,
  assignee text,
  visible_to_client boolean not null default true,
  created_at timestamptz not null default now()
);

-- ───────────── Content calendar ─────────────
create table if not exists public.gt_posts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.gt_clients(id) on delete cascade,
  publish_date date not null,
  publish_time time,
  platform text not null default 'Instagram' check (platform in ('Instagram','Facebook','LinkedIn','YouTube','WhatsApp','Google Business','Website','X')),
  format text not null default 'Reel' check (format in ('Reel','Carousel','Static post','Story','Video','Blog','Ad','Broadcast')),
  title text not null,
  caption text,
  hashtags text,
  media_url text,
  status text not null default 'Idea' check (status in ('Idea','In design','Awaiting approval','Changes requested','Approved','Scheduled','Posted')),
  client_feedback text,
  post_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ───────────── Reports ─────────────
create table if not exists public.gt_reports (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.gt_clients(id) on delete cascade,
  period_month date not null,               -- first day of the month
  reach int default 0,
  impressions int default 0,
  followers_gained int default 0,
  engagement_rate numeric(6,2) default 0,   -- percent
  website_visits int default 0,
  leads int default 0,
  ad_spend numeric(12,2) default 0,
  revenue numeric(12,2) default 0,
  highlights text,
  next_steps text,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  unique (client_id, period_month)
);

-- ───────────── Money ─────────────
create table if not exists public.gt_invoices (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.gt_clients(id) on delete cascade,
  invoice_no text not null unique,
  description text,
  amount numeric(12,2) not null default 0,
  issue_date date default current_date,
  due_date date,
  status text not null default 'Pending' check (status in ('Pending','Partially paid','Paid','Cancelled')),
  paid_on date,
  payment_link text,
  created_at timestamptz not null default now()
);

-- ───────────── Sales pipeline (team only) ─────────────
create table if not exists public.gt_leads (
  id uuid primary key default gen_random_uuid(),
  business text not null,
  contact text,
  phone text,
  source text default 'Instagram',
  interested_in text,
  est_value numeric(12,2) default 0,
  stage text not null default 'New' check (stage in ('New','Contacted','Meeting done','Proposal sent','Negotiation','Won','Lost')),
  next_follow_up date,
  notes text,
  created_at timestamptz not null default now()
);

-- ───────────── Client requests & comments ─────────────
create table if not exists public.gt_requests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.gt_clients(id) on delete cascade,
  title text not null,
  details text,
  status text not null default 'Open' check (status in ('Open','In progress','Done','Declined')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.gt_comments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.gt_clients(id) on delete cascade,
  entity_type text not null check (entity_type in ('post','project','request','report')),
  entity_id uuid not null,
  author_id uuid references auth.users(id) on delete set null,
  author_name text,
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists gt_posts_client_date on public.gt_posts (client_id, publish_date);
create index if not exists gt_tasks_client on public.gt_tasks (client_id);
create index if not exists gt_projects_client on public.gt_projects (client_id);
create index if not exists gt_invoices_client on public.gt_invoices (client_id);
create index if not exists gt_reports_client on public.gt_reports (client_id);
create index if not exists gt_comments_entity on public.gt_comments (entity_type, entity_id);
create index if not exists gt_requests_client on public.gt_requests (client_id);
create index if not exists gt_profiles_client on public.gt_profiles (client_id);
create index if not exists gt_invites_client on public.gt_invites (client_id);
create index if not exists gt_tasks_project on public.gt_tasks (project_id);
create index if not exists gt_requests_created_by on public.gt_requests (created_by);
create index if not exists gt_comments_author on public.gt_comments (author_id);
create index if not exists gt_comments_client on public.gt_comments (client_id);

-- ───────────── Helper functions ─────────────
create or replace function public.gt_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gt_profiles where id = (select auth.uid()) and role = 'admin');
$$;

create or replace function public.gt_my_client() returns uuid
language sql stable security definer set search_path = '' as $$
  select client_id from public.gt_profiles where id = (select auth.uid()) and role = 'client';
$$;

-- New login → profile, with role taken from the invite list (otherwise 'pending', no access).
create or replace function public.gt_handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare inv public.gt_invites%rowtype;
begin
  select * into inv from public.gt_invites where email = lower(new.email);
  insert into public.gt_profiles (id, email, full_name, role, client_id)
  values (new.id, lower(new.email), coalesce(new.raw_user_meta_data->>'full_name', ''),
          coalesce(inv.role, 'pending'), inv.client_id)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists gt_on_auth_user_created on auth.users;
create trigger gt_on_auth_user_created after insert on auth.users
  for each row execute function public.gt_handle_new_user();

-- Invite added after the person already signed up → upgrade their profile.
create or replace function public.gt_apply_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.email := lower(new.email);
  update public.gt_profiles set role = new.role, client_id = new.client_id where email = new.email;
  return new;
end $$;

drop trigger if exists gt_on_invite on public.gt_invites;
create trigger gt_on_invite before insert or update on public.gt_invites
  for each row execute function public.gt_apply_invite();

-- Invite removed → access removed.
create or replace function public.gt_revoke_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.gt_profiles set role = 'pending', client_id = null where email = old.email and role <> 'admin';
  return old;
end $$;

drop trigger if exists gt_on_invite_delete on public.gt_invites;
create trigger gt_on_invite_delete after delete on public.gt_invites
  for each row execute function public.gt_revoke_invite();

create or replace function public.gt_touch() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists gt_posts_touch on public.gt_posts;
create trigger gt_posts_touch before update on public.gt_posts
  for each row execute function public.gt_touch();

-- Clients approve or ask for changes on a post (they cannot edit anything else on it).
create or replace function public.gt_review_post(p_post uuid, p_decision text, p_feedback text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_decision not in ('Approved','Changes requested') then
    raise exception 'Invalid decision';
  end if;
  update public.gt_posts
     set status = p_decision, client_feedback = nullif(trim(p_feedback), '')
   where id = p_post
     and client_id = public.gt_my_client()
     and status in ('Awaiting approval','Changes requested','Approved');
  if not found then raise exception 'Post not found or not ready for review'; end if;
end $$;

revoke execute on function public.gt_review_post(uuid, text, text) from public, anon;
grant execute on function public.gt_review_post(uuid, text, text) to authenticated;
revoke execute on function public.gt_handle_new_user() from public, anon, authenticated;
revoke execute on function public.gt_apply_invite() from public, anon, authenticated;
revoke execute on function public.gt_revoke_invite() from public, anon, authenticated;

-- ───────────── Row level security ─────────────
alter table public.gt_clients  enable row level security;
alter table public.gt_profiles enable row level security;
alter table public.gt_invites  enable row level security;
alter table public.gt_projects enable row level security;
alter table public.gt_tasks    enable row level security;
alter table public.gt_posts    enable row level security;
alter table public.gt_reports  enable row level security;
alter table public.gt_invoices enable row level security;
alter table public.gt_leads    enable row level security;
alter table public.gt_requests enable row level security;
alter table public.gt_comments enable row level security;

-- Team (admin) can do everything
create policy gt_admin_all on public.gt_clients  for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
create policy gt_admin_all on public.gt_invites  for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
create policy gt_admin_all on public.gt_projects for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
create policy gt_admin_all on public.gt_tasks    for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
create policy gt_admin_all on public.gt_posts    for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
create policy gt_admin_all on public.gt_reports  for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
create policy gt_admin_all on public.gt_invoices for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
create policy gt_admin_all on public.gt_leads    for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
create policy gt_admin_all on public.gt_requests for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
create policy gt_admin_all on public.gt_comments for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));

-- Profiles: you see yourself; admins see and manage everyone
create policy gt_profiles_read on public.gt_profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.gt_is_admin()));
create policy gt_profiles_admin_update on public.gt_profiles for update to authenticated
  using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
create policy gt_profiles_admin_delete on public.gt_profiles for delete to authenticated
  using ((select public.gt_is_admin()));

-- Clients see only their own business
create policy gt_client_read on public.gt_clients  for select to authenticated using (id = (select public.gt_my_client()));
create policy gt_client_read on public.gt_projects for select to authenticated using (client_id = (select public.gt_my_client()));
create policy gt_client_read on public.gt_tasks    for select to authenticated using (client_id = (select public.gt_my_client()) and visible_to_client);
create policy gt_client_read on public.gt_posts    for select to authenticated using (client_id = (select public.gt_my_client()) and status <> 'Idea');
create policy gt_client_read on public.gt_reports  for select to authenticated using (client_id = (select public.gt_my_client()) and published);
create policy gt_client_read on public.gt_invoices for select to authenticated using (client_id = (select public.gt_my_client()) and status <> 'Cancelled');
create policy gt_client_read on public.gt_requests for select to authenticated using (client_id = (select public.gt_my_client()));
create policy gt_client_insert on public.gt_requests for insert to authenticated
  with check (client_id = (select public.gt_my_client()) and created_by = (select auth.uid()) and status = 'Open');
create policy gt_client_read on public.gt_comments for select to authenticated using (client_id = (select public.gt_my_client()));
create policy gt_client_insert on public.gt_comments for insert to authenticated
  with check (client_id = (select public.gt_my_client()) and author_id = (select auth.uid()));

-- Nobody signed-out can read anything
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'gt\_%' loop
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;



-- Helper functions are for signed-in users only
revoke execute on function public.gt_is_admin() from public, anon;
revoke execute on function public.gt_my_client() from public, anon;
grant execute on function public.gt_is_admin() to authenticated;
grant execute on function public.gt_my_client() to authenticated;

-- ═══════════ Part 2: employees, attendance, leave, timesheets ═══════════

-- ───────── Roles ─────────
alter table public.gt_profiles drop constraint if exists gt_profiles_role_check;
alter table public.gt_profiles add constraint gt_profiles_role_check check (role in ('admin','employee','client','pending'));
alter table public.gt_invites drop constraint if exists gt_invites_role_check;
alter table public.gt_invites add constraint gt_invites_role_check check (role in ('admin','employee','client'));
alter table public.gt_invites drop constraint if exists gt_invites_check;
alter table public.gt_invites add constraint gt_invites_check check (role <> 'client' or client_id is not null);

alter table public.gt_profiles
  add column if not exists phone text,
  add column if not exists designation text,
  add column if not exists department text,
  add column if not exists joined_on date;

alter table public.gt_invites add column if not exists designation text;

-- Who works on which client
create table if not exists public.gt_client_team (
  client_id uuid not null references public.gt_clients(id) on delete cascade,
  user_id uuid not null references public.gt_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (client_id, user_id)
);
create index if not exists gt_client_team_user on public.gt_client_team (user_id);

-- Assign tasks and posts to a person
alter table public.gt_tasks add column if not exists assignee_id uuid references public.gt_profiles(id) on delete set null;
alter table public.gt_posts add column if not exists assignee_id uuid references public.gt_profiles(id) on delete set null;
create index if not exists gt_tasks_assignee on public.gt_tasks (assignee_id);
create index if not exists gt_posts_assignee on public.gt_posts (assignee_id);

-- ───────── HR tables ─────────
create table if not exists public.gt_attendance (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.gt_profiles(id) on delete cascade,
  work_date date not null,
  check_in timestamptz not null default now(),
  check_out timestamptz,
  work_mode text not null default 'Office' check (work_mode in ('Office','Work from home','Client visit')),
  note text,
  created_at timestamptz not null default now(),
  unique (user_id, work_date),
  check (check_out is null or check_out > check_in)
);

create table if not exists public.gt_leaves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.gt_profiles(id) on delete cascade,
  leave_type text not null default 'Casual' check (leave_type in ('Casual','Sick','Paid','Unpaid','Half day')),
  from_date date not null,
  to_date date not null,
  reason text,
  status text not null default 'Pending' check (status in ('Pending','Approved','Rejected','Cancelled')),
  decided_by uuid references public.gt_profiles(id) on delete set null,
  decided_at timestamptz,
  admin_note text,
  created_at timestamptz not null default now(),
  check (to_date >= from_date)
);
create index if not exists gt_leaves_user on public.gt_leaves (user_id);
create index if not exists gt_leaves_decided_by on public.gt_leaves (decided_by);

create table if not exists public.gt_time_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.gt_profiles(id) on delete cascade,
  client_id uuid references public.gt_clients(id) on delete set null,
  task_id uuid references public.gt_tasks(id) on delete set null,
  work_date date not null default current_date,
  hours numeric(4,2) not null check (hours > 0 and hours <= 16),
  description text not null,
  created_at timestamptz not null default now()
);
create index if not exists gt_time_logs_user_date on public.gt_time_logs (user_id, work_date);
create index if not exists gt_time_logs_client on public.gt_time_logs (client_id);
create index if not exists gt_time_logs_task on public.gt_time_logs (task_id);

create table if not exists public.gt_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text,
  pinned boolean not null default false,
  author_id uuid references public.gt_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists gt_announcements_author on public.gt_announcements (author_id);

-- ───────── Helpers ─────────
create or replace function public.gt_is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gt_profiles where id = (select auth.uid()) and role in ('admin','employee'));
$$;

-- Can the signed-in person work on this client's records?
create or replace function public.gt_staff_can(p_client uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gt_profiles where id = (select auth.uid()) and role = 'admin')
      or exists (select 1 from public.gt_client_team t join public.gt_profiles p on p.id = t.user_id
                 where t.user_id = (select auth.uid()) and t.client_id = p_client and p.role = 'employee');
$$;

-- Client list for staff WITHOUT the fee (employees never see what clients pay)
create or replace function public.gt_team_clients()
returns table (id uuid, name text, contact_person text, phone text, email text, city text, industry text,
               package text, status text, start_date date, renewal_date date, services text[], assets_url text, notes text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, c.contact_person, c.phone, c.email, c.city, c.industry, c.package, c.status,
         c.start_date, c.renewal_date, c.services, c.assets_url, c.notes
  from public.gt_clients c
  where public.gt_staff_can(c.id)
  order by c.name;
$$;

-- People can edit their own name / phone, but never their own role
create or replace function public.gt_update_my_profile(p_full_name text, p_phone text)
returns void language sql security definer set search_path = '' as $$
  update public.gt_profiles set full_name = nullif(trim(p_full_name), ''), phone = nullif(trim(p_phone), '')
  where id = (select auth.uid());
$$;

-- Invite → profile now also carries role 'employee' and designation
create or replace function public.gt_handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare inv public.gt_invites%rowtype;
begin
  select * into inv from public.gt_invites where email = lower(new.email);
  insert into public.gt_profiles (id, email, full_name, role, client_id, designation, joined_on)
  values (new.id, lower(new.email), coalesce(new.raw_user_meta_data->>'full_name', ''),
          coalesce(inv.role, 'pending'), case when inv.role = 'client' then inv.client_id end,
          inv.designation, case when inv.role in ('admin','employee') then current_date end)
  on conflict (id) do nothing;
  return new;
end $$;

create or replace function public.gt_apply_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.email := lower(new.email);
  update public.gt_profiles
     set role = new.role,
         client_id = case when new.role = 'client' then new.client_id end,
         designation = coalesce(new.designation, designation),
         joined_on = case when new.role in ('admin','employee') then coalesce(joined_on, current_date) end
   where email = new.email;
  return new;
end $$;

create or replace function public.gt_revoke_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.gt_profiles set role = 'pending', client_id = null where email = old.email;
  return old;
end $$;

-- Admins decide leaves; stamp who and when
create or replace function public.gt_leave_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status and new.status in ('Approved','Rejected') then
    new.decided_by := (select auth.uid()); new.decided_at := now();
  end if;
  return new;
end $$;
drop trigger if exists gt_leaves_stamp on public.gt_leaves;
create trigger gt_leaves_stamp before update on public.gt_leaves for each row execute function public.gt_leave_stamp();

revoke execute on function public.gt_is_staff() from public, anon;
revoke execute on function public.gt_staff_can(uuid) from public, anon;
revoke execute on function public.gt_team_clients() from public, anon;
revoke execute on function public.gt_update_my_profile(text, text) from public, anon;
grant execute on function public.gt_is_staff(), public.gt_staff_can(uuid), public.gt_team_clients(), public.gt_update_my_profile(text, text) to authenticated;

-- ───────── Row level security ─────────
alter table public.gt_client_team   enable row level security;
alter table public.gt_attendance    enable row level security;
alter table public.gt_leaves        enable row level security;
alter table public.gt_time_logs     enable row level security;
alter table public.gt_announcements enable row level security;

create policy gt_admin_all on public.gt_client_team   for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
create policy gt_admin_all on public.gt_attendance    for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
create policy gt_admin_all on public.gt_leaves        for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
create policy gt_admin_all on public.gt_time_logs     for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
create policy gt_admin_all on public.gt_announcements for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));

-- Team directory: staff can see each other (names for "assign to")
create policy gt_staff_read_team on public.gt_profiles for select to authenticated
  using ((select public.gt_is_staff()) and role in ('admin','employee'));
create policy gt_staff_read_own on public.gt_client_team for select to authenticated using (user_id = (select auth.uid()));
create policy gt_staff_read on public.gt_announcements for select to authenticated using ((select public.gt_is_staff()));

-- Employees: their assigned clients' work
create policy gt_emp_select on public.gt_projects for select to authenticated using ((select public.gt_is_staff()) and public.gt_staff_can(client_id));
create policy gt_emp_insert on public.gt_projects for insert to authenticated with check ((select public.gt_is_staff()) and public.gt_staff_can(client_id));
create policy gt_emp_update on public.gt_projects for update to authenticated using ((select public.gt_is_staff()) and public.gt_staff_can(client_id)) with check (public.gt_staff_can(client_id));

create policy gt_emp_select on public.gt_posts for select to authenticated using ((select public.gt_is_staff()) and public.gt_staff_can(client_id));
create policy gt_emp_insert on public.gt_posts for insert to authenticated with check ((select public.gt_is_staff()) and public.gt_staff_can(client_id));
create policy gt_emp_update on public.gt_posts for update to authenticated using ((select public.gt_is_staff()) and public.gt_staff_can(client_id)) with check (public.gt_staff_can(client_id));
create policy gt_emp_delete on public.gt_posts for delete to authenticated using ((select public.gt_is_staff()) and public.gt_staff_can(client_id) and status in ('Idea','In design'));

create policy gt_emp_select on public.gt_reports for select to authenticated using ((select public.gt_is_staff()) and public.gt_staff_can(client_id));
create policy gt_emp_insert on public.gt_reports for insert to authenticated with check ((select public.gt_is_staff()) and public.gt_staff_can(client_id));
create policy gt_emp_update on public.gt_reports for update to authenticated using ((select public.gt_is_staff()) and public.gt_staff_can(client_id)) with check (public.gt_staff_can(client_id));

create policy gt_emp_select on public.gt_requests for select to authenticated using ((select public.gt_is_staff()) and public.gt_staff_can(client_id));
create policy gt_emp_update on public.gt_requests for update to authenticated using ((select public.gt_is_staff()) and public.gt_staff_can(client_id)) with check (public.gt_staff_can(client_id));

create policy gt_emp_select on public.gt_comments for select to authenticated using ((select public.gt_is_staff()) and public.gt_staff_can(client_id));
create policy gt_emp_insert on public.gt_comments for insert to authenticated with check ((select public.gt_is_staff()) and public.gt_staff_can(client_id) and author_id = (select auth.uid()));

-- Tasks: assigned clients' tasks, plus any task assigned to me (incl. internal ones)
create policy gt_emp_select on public.gt_tasks for select to authenticated
  using ((select public.gt_is_staff()) and (assignee_id = (select auth.uid()) or (client_id is not null and public.gt_staff_can(client_id))));
create policy gt_emp_insert on public.gt_tasks for insert to authenticated
  with check ((select public.gt_is_staff()) and (client_id is null or public.gt_staff_can(client_id)));
create policy gt_emp_update on public.gt_tasks for update to authenticated
  using ((select public.gt_is_staff()) and (assignee_id = (select auth.uid()) or (client_id is not null and public.gt_staff_can(client_id))))
  with check (client_id is null or public.gt_staff_can(client_id));

-- Own attendance: check in once a day, check out later
create policy gt_own_select on public.gt_attendance for select to authenticated using (user_id = (select auth.uid()));
create policy gt_own_insert on public.gt_attendance for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.gt_is_staff()) and work_date between current_date - 1 and current_date + 1);
create policy gt_own_update on public.gt_attendance for update to authenticated
  using (user_id = (select auth.uid()) and work_date >= current_date - 1) with check (user_id = (select auth.uid()));

-- Own leaves: apply, see, cancel while pending
create policy gt_own_select on public.gt_leaves for select to authenticated using (user_id = (select auth.uid()));
create policy gt_own_insert on public.gt_leaves for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'Pending' and (select public.gt_is_staff()));
create policy gt_own_update on public.gt_leaves for update to authenticated
  using (user_id = (select auth.uid()) and status = 'Pending') with check (user_id = (select auth.uid()) and status in ('Pending','Cancelled'));

-- Own timesheet
create policy gt_own_all on public.gt_time_logs for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (select public.gt_is_staff()) and (client_id is null or public.gt_staff_can(client_id)));

-- Stop employees from approving their own leave: a column-level guard
create or replace function public.gt_leave_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not public.gt_is_admin() and (new.decided_by is distinct from old.decided_by or new.admin_note is distinct from old.admin_note
       or new.user_id <> old.user_id) then
    raise exception 'Only an admin can decide on leave';
  end if;
  return new;
end $$;
drop trigger if exists gt_leaves_guard on public.gt_leaves;
create trigger gt_leaves_guard before update on public.gt_leaves for each row execute function public.gt_leave_guard();

-- Honest attendance: for employees the server sets the clock times, not the browser
create or replace function public.gt_attendance_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.gt_is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    new.work_date := (now() at time zone 'Asia/Kolkata')::date;
    new.check_in := now();
    new.check_out := null;
  else
    new.work_date := old.work_date; new.check_in := old.check_in; new.user_id := old.user_id;
    if new.check_out is distinct from old.check_out then new.check_out := now(); end if;
  end if;
  return new;
end $$;
drop trigger if exists gt_attendance_guard on public.gt_attendance;
create trigger gt_attendance_guard before insert or update on public.gt_attendance for each row execute function public.gt_attendance_guard();

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'gt\_%' loop
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;


-- ───────── Data API access (required on Supabase projects created after 30 May 2026) ─────────
-- New projects no longer expose public tables automatically. Signed-in users get table access here;
-- row-level security above still decides exactly which rows each person can see or change.
grant usage on schema public to authenticated, service_role;
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'gt\_%' loop
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- ═══════════ Part 3: one-time projects, invoices, settings, expenses, payroll ═══════════
-- ───────── Clients: monthly retainer vs one-time project ─────────
alter table public.gt_clients
  add column if not exists billing_type text not null default 'Monthly retainer',
  add column if not exists project_value numeric(12,2) not null default 0,
  add column if not exists gstin text,
  add column if not exists address text;
alter table public.gt_clients drop constraint if exists gt_clients_billing_type_check;
alter table public.gt_clients add constraint gt_clients_billing_type_check check (billing_type in ('Monthly retainer','One-time project'));

-- Existing clients on the "One-time project" package become one-time: their fee moves to project value, no renewal.
update public.gt_clients
   set billing_type = 'One-time project',
       project_value = case when coalesce(project_value, 0) = 0 then coalesce(monthly_fee, 0) else project_value end,
       monthly_fee = 0,
       renewal_date = null
 where package = 'One-time project' and billing_type <> 'One-time project';

-- Employee client list (still without any money fields) now includes billing type
drop function if exists public.gt_team_clients();
create function public.gt_team_clients()
returns table (id uuid, name text, contact_person text, phone text, email text, city text, industry text,
               package text, status text, start_date date, renewal_date date, services text[], assets_url text, notes text,
               billing_type text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, c.contact_person, c.phone, c.email, c.city, c.industry, c.package, c.status,
         c.start_date, case when c.billing_type = 'One-time project' then null else c.renewal_date end,
         c.services, c.assets_url, c.notes, c.billing_type
  from public.gt_clients c
  where public.gt_staff_can(c.id)
  order by c.name;
$$;
revoke execute on function public.gt_team_clients() from public, anon;
grant execute on function public.gt_team_clients() to authenticated;

-- ───────── Invoices: line items, GST, discount ─────────
alter table public.gt_invoices
  add column if not exists items jsonb not null default '[]'::jsonb,
  add column if not exists subtotal numeric(12,2),
  add column if not exists discount numeric(12,2) not null default 0,
  add column if not exists tax_percent numeric(5,2) not null default 0,
  add column if not exists tax_amount numeric(12,2) not null default 0,
  add column if not exists invoice_type text not null default 'Retainer',
  add column if not exists notes text;
alter table public.gt_invoices drop constraint if exists gt_invoices_invoice_type_check;
alter table public.gt_invoices add constraint gt_invoices_invoice_type_check check (invoice_type in ('Retainer','Project','Ad spend','Other'));
update public.gt_invoices set subtotal = amount where subtotal is null;

-- ───────── Agency settings (shown on invoices & payslips) ─────────
create table if not exists public.gt_settings (
  id int primary key default 1 check (id = 1),
  business_name text not null default 'Grow Together',
  tagline text default 'Digital Marketing Agency',
  address text default 'Office No. 503, Krish Elite, Sardar Patel Ring Road, Nr. Vishala Landmark, Nikol, Ahmedabad, Gujarat 380049',
  phone text default '+91 70165 92217',
  email text default 'growtogether2163@gmail.com',
  website text default 'growtogethers.com',
  gstin text,
  pan text,
  bank_name text,
  account_name text,
  account_number text,
  ifsc text,
  upi_id text,
  invoice_prefix text not null default 'GT',
  default_tax_percent numeric(5,2) not null default 0,
  payment_due_days int not null default 7,
  invoice_terms text default 'Please pay within the due date. Thank you for growing with us!',
  updated_at timestamptz not null default now()
);
insert into public.gt_settings (id) values (1) on conflict (id) do nothing;

-- ───────── Expenses ─────────
create table if not exists public.gt_expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null default current_date,
  category text not null default 'Other' check (category in ('Rent','Software & tools','Internet & phone','Electricity & utilities',
    'Equipment','Office supplies','Travel','Food & refreshments','Marketing (own)','Ad spend for clients','Freelancers','Training',
    'Taxes & fees','Bank charges','Other')),
  description text not null,
  vendor text,
  amount numeric(12,2) not null check (amount > 0),
  gst_amount numeric(12,2) not null default 0,
  paid_via text default 'UPI',
  client_id uuid references public.gt_clients(id) on delete set null,
  recurring boolean not null default false,
  receipt_url text,
  created_by uuid references public.gt_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists gt_expenses_date on public.gt_expenses (expense_date);
create index if not exists gt_expenses_client on public.gt_expenses (client_id);
create index if not exists gt_expenses_created_by on public.gt_expenses (created_by);

-- ───────── Salaries & payroll ─────────
create table if not exists public.gt_salary_profiles (
  user_id uuid primary key references public.gt_profiles(id) on delete cascade,
  monthly_salary numeric(12,2) not null default 0 check (monthly_salary >= 0),
  effective_from date default current_date,
  bank_details text,
  pan text,
  notes text,
  updated_at timestamptz not null default now()
);

create table if not exists public.gt_payroll (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.gt_profiles(id) on delete cascade,
  month date not null,                         -- first day of the month
  base_salary numeric(12,2) not null default 0,
  working_days numeric(5,2) not null default 26,
  present_days numeric(5,2) not null default 0,
  paid_leave_days numeric(5,2) not null default 0,
  lop_days numeric(5,2) not null default 0,    -- loss-of-pay days
  lop_amount numeric(12,2) not null default 0,
  bonus numeric(12,2) not null default 0,
  deductions numeric(12,2) not null default 0, -- advance recovery, TDS, PF etc.
  deduction_note text,
  net_pay numeric(12,2) not null default 0,
  status text not null default 'Draft' check (status in ('Draft','Paid')),
  paid_on date,
  pay_mode text,
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, month)
);
create index if not exists gt_payroll_month on public.gt_payroll (month);

-- ───────── Row level security ─────────
alter table public.gt_settings        enable row level security;
alter table public.gt_expenses        enable row level security;
alter table public.gt_salary_profiles enable row level security;
alter table public.gt_payroll         enable row level security;

drop policy if exists gt_admin_all on public.gt_settings;
drop policy if exists gt_read_settings on public.gt_settings;
drop policy if exists gt_admin_all on public.gt_expenses;
drop policy if exists gt_admin_all on public.gt_salary_profiles;
drop policy if exists gt_own_read on public.gt_salary_profiles;
drop policy if exists gt_admin_all on public.gt_payroll;
drop policy if exists gt_own_read on public.gt_payroll;

create policy gt_admin_all on public.gt_settings for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
-- everyone signed in (team and clients) can read agency details for invoices/payslips
create policy gt_read_settings on public.gt_settings for select to authenticated using (true);

create policy gt_admin_all on public.gt_expenses for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));

create policy gt_admin_all on public.gt_salary_profiles for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
create policy gt_own_read on public.gt_salary_profiles for select to authenticated using (user_id = (select auth.uid()));

create policy gt_admin_all on public.gt_payroll for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
-- employees see their own payslips once marked Paid
create policy gt_own_read on public.gt_payroll for select to authenticated using (user_id = (select auth.uid()) and status = 'Paid');

-- ───────── Data API access (needed on new Supabase projects) ─────────
grant usage on schema public to authenticated, service_role;
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'gt\_%' loop
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;



-- ───────── First admin ─────────
-- This email becomes admin when it signs up. Change it here if you want a different first admin.
insert into public.gt_invites (email, role) values ('growtogether2163@gmail.com', 'admin')
on conflict (email) do nothing;

select 'Grow Together portal database is ready ✓' as result;
