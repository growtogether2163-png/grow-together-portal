-- ═══════════════════════════════════════════════════════════════════
-- Grow Together portal · Update 005
-- Quotations & proposals (CRM), Meta ads calendar, payslip details.
-- Safe to run more than once. Run AFTER 004_crm_cash.sql.
-- ═══════════════════════════════════════════════════════════════════

-- ───────── Quotations & proposals ─────────
create table if not exists public.gt_quotes (
  id uuid primary key default gen_random_uuid(),
  doc_type text not null default 'Quotation' check (doc_type in ('Quotation','Proposal')),
  quote_no text not null unique,
  lead_id uuid references public.gt_leads(id) on delete set null,
  client_id uuid references public.gt_clients(id) on delete set null,
  to_name text not null,                 -- business name printed on the document
  to_contact text,
  to_phone text,
  to_email text,
  to_address text,
  to_gstin text,
  title text,                            -- e.g. "Social media & Meta ads plan"
  issue_date date not null default current_date,
  valid_until date,
  sections jsonb not null default '[]',  -- proposals: [{title, body}]
  items jsonb not null default '[]',     -- [{description, qty, rate}]
  subtotal numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  tax_percent numeric(5,2) not null default 0,
  tax_amount numeric(12,2) not null default 0,
  amount numeric(12,2) not null default 0,
  terms text,
  notes text,
  status text not null default 'Draft' check (status in ('Draft','Sent','Accepted','Rejected')),
  sent_at timestamptz,
  decided_at timestamptz,
  invoice_id uuid references public.gt_invoices(id) on delete set null,
  created_by uuid references public.gt_profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists gt_quotes_lead on public.gt_quotes (lead_id);
create index if not exists gt_quotes_client on public.gt_quotes (client_id);
create index if not exists gt_quotes_created_by on public.gt_quotes (created_by);

drop trigger if exists gt_quotes_touch on public.gt_quotes;
create trigger gt_quotes_touch before update on public.gt_quotes
  for each row execute function public.gt_touch();

-- Next number for a quotation (QT-2026-001) or proposal (PR-2026-001), counted across everyone's documents
create or replace function public.gt_next_quote_no(p_type text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare pre text; n int;
begin
  if not (public.gt_is_admin() or public.gt_has_perm('crm')) then raise exception 'Not allowed'; end if;
  pre := (case when p_type = 'Proposal' then 'PR' else 'QT' end) || '-' || extract(year from current_date)::int || '-';
  select coalesce(max((regexp_match(quote_no, '^' || pre || '(\d+)$'))[1]::int), 0) + 1 into n
    from public.gt_quotes where quote_no like pre || '%';
  return pre || lpad(n::text, 3, '0');
end $$;
revoke execute on function public.gt_next_quote_no(text) from public, anon;
grant execute on function public.gt_next_quote_no(text) to authenticated;

alter table public.gt_quotes enable row level security;
drop policy if exists gt_admin_all on public.gt_quotes;
drop policy if exists gt_emp_select on public.gt_quotes;
drop policy if exists gt_emp_insert on public.gt_quotes;
drop policy if exists gt_emp_update on public.gt_quotes;
drop policy if exists gt_emp_delete on public.gt_quotes;
create policy gt_admin_all on public.gt_quotes for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
-- Employees with the CRM permission: their own documents, and documents for leads they work on
create policy gt_emp_select on public.gt_quotes for select to authenticated
  using ((select public.gt_has_perm('crm')) and (created_by = (select auth.uid()) or (lead_id is not null and public.gt_can_lead(lead_id))));
create policy gt_emp_insert on public.gt_quotes for insert to authenticated
  with check ((select public.gt_has_perm('crm')) and created_by = (select auth.uid()) and (lead_id is null or public.gt_can_lead(lead_id)));
create policy gt_emp_update on public.gt_quotes for update to authenticated
  using ((select public.gt_has_perm('crm')) and (created_by = (select auth.uid()) or (lead_id is not null and public.gt_can_lead(lead_id))))
  with check ((select public.gt_has_perm('crm')) and (lead_id is null or public.gt_can_lead(lead_id)));
create policy gt_emp_delete on public.gt_quotes for delete to authenticated
  using ((select public.gt_has_perm('crm')) and created_by = (select auth.uid()) and status = 'Draft');

-- Default text for quotations and proposals
alter table public.gt_settings
  add column if not exists quote_terms text,
  add column if not exists quote_valid_days int not null default 15;

-- ───────── Meta ads: creatives & upload calendar ─────────
create table if not exists public.gt_ads (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.gt_clients(id) on delete cascade,
  title text not null,                    -- ad name
  campaign text,
  ad_set text,
  objective text not null default 'Leads' check (objective in ('Awareness','Traffic','Engagement','Leads','App promotion','Sales')),
  placement text not null default 'Facebook & Instagram',
  format text not null default 'Image' check (format in ('Image','Video','Carousel','Reel','Story','Collection')),
  creative_size text,                     -- 1:1, 4:5, 9:16, 1.91:1
  creative_url text,                      -- design link (Canva, Drive, Figma) or direct image link
  thumbnail_url text,                     -- optional direct image link for the preview
  primary_text text,
  headline text,
  description text,
  cta text,
  destination text,                       -- website, WhatsApp number, lead form, Instagram profile…
  audience text,
  daily_budget numeric(12,2),
  total_budget numeric(12,2),
  upload_date date not null,              -- when the ad goes into Ads Manager / goes live
  end_date date,
  status text not null default 'Idea' check (status in ('Idea','In design','Awaiting approval','Changes requested','Approved','Uploaded','Live','Paused','Completed')),
  client_feedback text,
  assignee_id uuid references public.gt_profiles(id) on delete set null,
  meta_ad_id text,                        -- ID from Ads Manager after upload
  spend numeric(12,2),
  results int,
  result_type text,                       -- Leads, Messages, Purchases, Clicks…
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists gt_ads_client_date on public.gt_ads (client_id, upload_date);
create index if not exists gt_ads_assignee on public.gt_ads (assignee_id);

drop trigger if exists gt_ads_touch on public.gt_ads;
create trigger gt_ads_touch before update on public.gt_ads
  for each row execute function public.gt_touch();

-- Clients approve an ad or ask for changes (they cannot edit anything else)
create or replace function public.gt_review_ad(p_ad uuid, p_decision text, p_feedback text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_decision not in ('Approved','Changes requested') then raise exception 'Invalid decision'; end if;
  update public.gt_ads
     set status = p_decision, client_feedback = nullif(trim(p_feedback), '')
   where id = p_ad
     and client_id = public.gt_my_client()
     and status in ('Awaiting approval','Changes requested','Approved');
  if not found then raise exception 'Ad not found or not ready for review'; end if;
end $$;
revoke execute on function public.gt_review_ad(uuid, text, text) from public, anon;
grant execute on function public.gt_review_ad(uuid, text, text) to authenticated;

alter table public.gt_ads enable row level security;
drop policy if exists gt_admin_all on public.gt_ads;
drop policy if exists gt_client_read on public.gt_ads;
drop policy if exists gt_emp_select on public.gt_ads;
drop policy if exists gt_emp_insert on public.gt_ads;
drop policy if exists gt_emp_update on public.gt_ads;
drop policy if exists gt_emp_delete on public.gt_ads;
create policy gt_admin_all on public.gt_ads for all to authenticated using ((select public.gt_is_admin())) with check ((select public.gt_is_admin()));
create policy gt_client_read on public.gt_ads for select to authenticated using (client_id = (select public.gt_my_client()) and status not in ('Idea','In design'));
-- Employees with the "ads" permission, for the clients assigned to them
create policy gt_emp_select on public.gt_ads for select to authenticated using ((select public.gt_has_perm('ads')) and public.gt_staff_can(client_id));
create policy gt_emp_insert on public.gt_ads for insert to authenticated with check ((select public.gt_has_perm('ads')) and public.gt_staff_can(client_id));
create policy gt_emp_update on public.gt_ads for update to authenticated using ((select public.gt_has_perm('ads')) and public.gt_staff_can(client_id)) with check (public.gt_staff_can(client_id));
create policy gt_emp_delete on public.gt_ads for delete to authenticated using ((select public.gt_has_perm('ads')) and public.gt_staff_can(client_id) and status in ('Idea','In design'));

-- Comments on ads use the existing comments table (entity = 'ad')
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.gt_comments'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%entity_type%' loop
    execute format('alter table public.gt_comments drop constraint %I', c);
  end loop;
end $$;
alter table public.gt_comments add constraint gt_comments_entity_type_check
  check (entity_type in ('post','project','request','report','ad'));

-- ───────── Payslip details ─────────
alter table public.gt_salary_profiles
  add column if not exists department text,
  add column if not exists bank_name text,
  add column if not exists ifsc text,
  add column if not exists work_location text;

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

select 'Quotations, proposals & ads calendar installed ✓' as result;
