-- Company insurance policies, who is covered, and a record of PF/ESI filings.
create table insurance_policies (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  kind text not null check (kind in ('health', 'accident', 'term')),
  insurer text not null,
  policy_number text not null,
  start_date date not null,
  end_date date check (end_date is null or end_date >= start_date),
  sum_insured numeric(14,2) not null default 0 check (sum_insured >= 0),
  created_at timestamptz not null default now(),
  unique (company_id, id)
);

create table insurance_members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  policy_id uuid not null,
  employee_id uuid not null references employees(id) on delete cascade,
  member_id text,
  dependents text,
  employee_monthly numeric(12,2) not null default 0 check (employee_monthly >= 0),
  employer_monthly numeric(12,2) not null default 0 check (employer_monthly >= 0),
  unique (policy_id, employee_id),
  foreign key (company_id, policy_id) references insurance_policies(company_id, id) on delete cascade
);

create table statutory_filings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  kind text not null check (kind in ('pf', 'esi')),
  month date not null,
  reference text not null,
  amount numeric(14,2) not null check (amount >= 0),
  paid_on date not null,
  created_at timestamptz not null default now(),
  unique (company_id, kind, month)
);

alter table insurance_policies enable row level security;
alter table insurance_members enable row level security;
alter table statutory_filings enable row level security;

create policy insurance_policies_staff on insurance_policies for all
  using (auth_admin_like(company_id) or auth_payroll_staff(company_id))
  with check (auth_admin_like(company_id) or auth_payroll_staff(company_id));
create policy insurance_policies_member on insurance_policies for select using (
  exists (select 1 from insurance_members m where m.policy_id = insurance_policies.id and m.employee_id = auth_current_employee_id(insurance_policies.company_id)));

create policy insurance_members_staff on insurance_members for all
  using (auth_admin_like(company_id) or auth_payroll_staff(company_id))
  with check ((auth_admin_like(company_id) or auth_payroll_staff(company_id))
    and exists (select 1 from employees e where e.id = insurance_members.employee_id and e.company_id = insurance_members.company_id));
create policy insurance_members_own on insurance_members for select using (employee_id = auth_current_employee_id(company_id));

create policy statutory_filings_write on statutory_filings for all
  using (auth_payroll_staff(company_id)) with check (auth_payroll_staff(company_id));
create policy statutory_filings_read on statutory_filings for select using (auth_admin_like(company_id));
