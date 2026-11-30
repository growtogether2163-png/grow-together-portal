-- ════════════════════════════════════════════════════════════════════
-- Grow Together portal, update 3: one-time projects, invoice PDFs,
-- agency settings, expenses, salaries & payroll.
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run once
-- on a project that already ran setup.sql (it is already inside setup.sql
-- for brand-new installs).
-- ════════════════════════════════════════════════════════════════════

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

select 'Finance update installed ✓' as result;
