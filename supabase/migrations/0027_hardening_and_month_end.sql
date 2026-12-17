-- Security fixes, server-side punching, approvals, weekly offs / roster,
-- month lock, atomic payroll save.

-- ── Settings, geofence, roster, one-off pay inputs, month lock ──────
alter table company_settings add column if not exists weekly_offs int[] not null default '{0,6}'; -- 0 = Sunday
alter table company_settings add column if not exists enforce_geofence boolean not null default false;
alter table branches add column if not exists latitude double precision;
alter table branches add column if not exists longitude double precision;
alter table branches add column if not exists geofence_radius_m int not null default 200;
alter table attendance_records add column if not exists check_out_location jsonb;
alter table reimbursements add column if not exists payroll_item_id uuid references payroll_items(id) on delete set null;

create table roster_entries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  work_date date not null,
  shift_id uuid references shifts(id),
  is_off boolean not null default false,
  unique (employee_id, work_date)
);
create table payroll_inputs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  kind text not null check (kind in ('earning', 'deduction')),
  label text not null,
  amount numeric not null check (amount > 0),
  taxable boolean not null default true,
  payroll_item_id uuid references payroll_items(id) on delete set null,
  created_at timestamptz not null default now()
);
create table attendance_locks (
  company_id uuid not null references companies(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  locked_by uuid references platform_users(id),
  locked_at timestamptz not null default now(),
  primary key (company_id, month)
);

-- Salary and TDS already paid this year before this system was adopted.
create table payroll_opening_balances (
  company_id uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  financial_year text not null,
  taxable_paid numeric not null default 0 check (taxable_paid >= 0),
  tds_paid numeric not null default 0 check (tds_paid >= 0),
  primary key (employee_id, financial_year)
);

create or replace function auth_payroll_staff(c uuid) returns boolean as $$
  select auth_is_platform_super_admin()
    or auth_has_company_role(c, 'company_owner')
    or auth_has_company_role(c, 'company_admin')
    or auth_has_company_role(c, 'payroll_admin');
$$ language sql stable security definer;

alter table roster_entries enable row level security;
alter table payroll_opening_balances enable row level security;
alter table payroll_inputs enable row level security;
alter table attendance_locks enable row level security;
create policy roster_select on roster_entries for select using (
  auth_admin_like(company_id) or employee_id = auth_current_employee_id(company_id) or auth_is_manager_of(employee_id));
create policy roster_write on roster_entries for all using (auth_admin_like(company_id))
  with check (auth_admin_like(company_id) and exists (select 1 from employees e where e.id = employee_id and e.company_id = roster_entries.company_id));
create policy payroll_inputs_all on payroll_inputs for all using (auth_payroll_staff(company_id) or auth_admin_like(company_id))
  with check ((auth_payroll_staff(company_id) or auth_admin_like(company_id))
    and exists (select 1 from employees e where e.id = employee_id and e.company_id = payroll_inputs.company_id));
create policy attendance_locks_select on attendance_locks for select using (auth_is_company_member(company_id));
create policy attendance_locks_write on attendance_locks for all using (auth_admin_like(company_id) or auth_payroll_staff(company_id))
  with check (auth_admin_like(company_id) or auth_payroll_staff(company_id));
create policy openings_all on payroll_opening_balances for all using (auth_payroll_staff(company_id) or auth_admin_like(company_id))
  with check ((auth_payroll_staff(company_id) or auth_admin_like(company_id))
    and exists (select 1 from employees e where e.id = employee_id and e.company_id = payroll_opening_balances.company_id));
-- Payroll admins need to read what payroll is computed from.
create policy attendance_records_payroll_select on attendance_records for select using (auth_payroll_staff(company_id));
create policy leave_requests_payroll_select on leave_requests for select using (auth_payroll_staff(company_id));
create policy reimbursements_payroll_select on reimbursements for select using (auth_payroll_staff(company_id));
create policy loans_payroll_select on loans for select using (
  exists (select 1 from employees e where e.id = employee_id and auth_payroll_staff(e.company_id)));
create policy loan_repayments_payroll_select on loan_repayments for select using (
  exists (select 1 from loans l join employees e on e.id = l.employee_id where l.id = loan_id and auth_payroll_staff(e.company_id)));
create policy tax_declarations_payroll_select on tax_declarations for select using (auth_payroll_staff(company_id));
create policy tax_items_payroll_select on tax_declaration_items for select using (
  exists (select 1 from tax_declarations d where d.id = declaration_id and auth_payroll_staff(d.company_id)));

-- ── Employees can no longer write their own attendance ──────────────
drop policy if exists attendance_records_insert on attendance_records;
drop policy if exists attendance_records_update on attendance_records;
create policy attendance_records_insert on attendance_records for insert with check (
  auth_admin_like(company_id) and exists (select 1 from employees e where e.id = employee_id and e.company_id = attendance_records.company_id));
create policy attendance_records_update on attendance_records for update using (auth_admin_like(company_id));
drop policy if exists attendance_corrections_insert on attendance_corrections;
create policy attendance_corrections_insert on attendance_corrections for insert with check (
  status = 'pending' and exists (select 1 from employees e where e.id = employee_id and e.auth_user_id = auth.uid()));
drop policy if exists attendance_corrections_update on attendance_corrections;

-- ── Requests must start as pending; decisions go through functions ──
drop policy if exists leave_requests_insert on leave_requests;
create policy leave_requests_insert on leave_requests for insert with check (
  status = 'pending' and employee_id = auth_current_employee_id(company_id));
drop policy if exists leave_requests_update on leave_requests;

drop policy if exists reimbursements_insert on reimbursements;
create policy reimbursements_insert on reimbursements for insert with check (
  status = 'pending' and payroll_item_id is null and employee_id = auth_current_employee_id(company_id));
drop policy if exists reimbursement_items_all on reimbursement_items;
create policy reimbursement_items_select on reimbursement_items for select using (
  exists (select 1 from reimbursements r where r.id = reimbursement_id and (
    auth_admin_like(r.company_id) or auth_has_company_role(r.company_id, 'finance') or auth_payroll_staff(r.company_id)
    or r.employee_id = auth_current_employee_id(r.company_id))));
create policy reimbursement_items_insert on reimbursement_items for insert with check (
  amount > 0 and exists (select 1 from reimbursements r where r.id = reimbursement_id and r.status = 'pending'
    and r.employee_id = auth_current_employee_id(r.company_id)));

create policy loans_self_request on loans for insert with check (
  status = 'pending' and disbursed_at is null and principal_amount > 0 and tenure_months > 0
  and exists (select 1 from employees e where e.id = employee_id and e.auth_user_id = auth.uid()));

-- ── Tax proofs: only someone else with HR/payroll rights can verify ─
create or replace function guard_tax_item() returns trigger as $$
declare c uuid; emp uuid;
begin
  if auth.uid() is null then return new; end if;
  select company_id, employee_id into c, emp from tax_declarations where id = new.declaration_id;
  if (tg_op = 'INSERT' and new.status in ('verified', 'rejected'))
     or (tg_op = 'UPDATE' and (new.status in ('verified', 'rejected') or old.status = 'verified')) then
    if not (auth_admin_like(c) or auth_payroll_staff(c)) then
      raise exception 'Only HR or payroll can verify or change a verified proof';
    end if;
    if auth_owns_employee(emp) and not auth_has_company_role(c, 'company_owner') then
      raise exception 'You cannot verify your own tax proof';
    end if;
  end if;
  return new;
end;
$$ language plpgsql security definer;
create trigger trg_guard_tax_item before insert or update on tax_declaration_items
  for each row execute function guard_tax_item();

-- ── Month lock ──────────────────────────────────────────────────────
create or replace function is_month_locked(c uuid, d date) returns boolean as $$
  select exists (select 1 from attendance_locks where company_id = c and month = date_trunc('month', d)::date);
$$ language sql stable security definer;

create or replace function guard_locked_attendance() returns trigger as $$
begin
  if (tg_op <> 'INSERT' and is_month_locked(old.company_id, old.work_date))
     or (tg_op <> 'DELETE' and is_month_locked(new.company_id, new.work_date)) then
    raise exception 'Attendance for this month is locked';
  end if;
  return coalesce(new, old);
end;
$$ language plpgsql;
create trigger trg_guard_locked_attendance before insert or update or delete on attendance_records
  for each row execute function guard_locked_attendance();

-- ── Working-day helpers ─────────────────────────────────────────────
create or replace function is_off_day(c uuid, emp uuid, d date) returns boolean as $$
  select coalesce(
    (select is_off from roster_entries where employee_id = emp and work_date = d),
    extract(dow from d)::int = any (coalesce((select weekly_offs from company_settings where company_id = c), '{0,6}'))
      or exists (select 1 from holidays where company_id = c and date = d and not is_optional));
$$ language sql stable security definer;

-- Leave length is computed here (offs and holidays excluded), never trusted from the client.
create or replace function set_leave_days() returns trigger as $$
begin
  if new.end_date < new.start_date or new.end_date - new.start_date > 366 then
    raise exception 'Invalid leave dates';
  end if;
  select count(*) into new.days from generate_series(new.start_date, new.end_date, interval '1 day') g
    where not is_off_day(new.company_id, new.employee_id, g::date);
  if new.days = 0 then raise exception 'These dates are all weekly offs or holidays'; end if;
  if exists (select 1 from leave_requests where employee_id = new.employee_id and status in ('pending', 'approved')
             and daterange(start_date, end_date, '[]') && daterange(new.start_date, new.end_date, '[]')) then
    raise exception 'You already have leave for some of these dates';
  end if;
  return new;
end;
$$ language plpgsql security definer;
create trigger trg_set_leave_days before insert on leave_requests for each row execute function set_leave_days();

-- ── Punch in / out: server clock, company time zone, geofence ───────
create or replace function distance_m(lat1 float8, lng1 float8, lat2 float8, lng2 float8) returns float8 as $$
  select 2 * 6371000 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))));
$$ language sql immutable;

create or replace function punch(p_action text, p_lat float8 default null, p_lng float8 default null) returns void as $$
declare
  emp employees%rowtype; tz text; local_now timestamp; today date; loc jsonb;
  sh shifts%rowtype; rec attendance_records%rowtype; late int := 0; dur int; worked int; st text; ot int := 0;
begin
  select * into emp from employees where auth_user_id = auth.uid() and status <> 'exited' limit 1;
  if emp.id is null then raise exception 'No active employee profile for this login'; end if;
  select coalesce((select timezone from company_settings where company_id = emp.company_id), 'Asia/Kolkata') into tz;
  local_now := now() at time zone tz; today := local_now::date;
  if p_lat is not null and p_lng is not null then loc := jsonb_build_object('lat', p_lat, 'lng', p_lng); end if;

  if coalesce((select enforce_geofence from company_settings where company_id = emp.company_id), false) then
    if loc is null then raise exception 'Turn on location to punch'; end if;
    if not exists (select 1 from branches b where b.company_id = emp.company_id and (emp.branch_id is null or b.id = emp.branch_id)
                   and b.latitude is not null and distance_m(p_lat, p_lng, b.latitude, b.longitude) <= b.geofence_radius_m) then
      raise exception 'You are outside the allowed office area';
    end if;
  end if;

  if p_action = 'out' then
    -- newest open punch, so night shifts that cross midnight work
    select * into rec from attendance_records where employee_id = emp.id and check_in_at is not null
      and check_out_at is null and check_in_at > now() - interval '20 hours' order by check_in_at desc limit 1;
    if rec.id is null then raise exception 'Punch in before punching out'; end if;
  end if;

  select s.* into sh from shifts s where s.id = coalesce(
    (select shift_id from roster_entries where employee_id = emp.id and work_date = coalesce(rec.work_date, today)),
    (select shift_id from shift_assignments where employee_id = emp.id and effective_from <= coalesce(rec.work_date, today)
       and (effective_to is null or effective_to >= coalesce(rec.work_date, today)) order by effective_from desc limit 1));

  if p_action = 'in' then
    if sh.id is not null then
      late := greatest(0, floor(extract(epoch from (local_now - (today + sh.start_time))) / 60)::int - sh.grace_minutes);
    end if;
    insert into attendance_records (company_id, employee_id, work_date, check_in_at, check_in_source, check_in_location, status, late_minutes)
    values (emp.company_id, emp.id, today, now(), 'app', loc, case when late > 0 then 'late' else 'present' end, late)
    on conflict (employee_id, work_date) do update set check_in_at = excluded.check_in_at, check_in_source = excluded.check_in_source,
      check_in_location = excluded.check_in_location, status = excluded.status, late_minutes = excluded.late_minutes
    where attendance_records.check_in_at is null;
  elsif p_action = 'out' then
    st := case when rec.late_minutes > 0 then 'late' else 'present' end;
    if sh.id is not null then
      dur := (extract(epoch from (sh.end_time - sh.start_time)) / 60)::int;
      if dur <= 0 then dur := dur + 1440; end if;
      worked := floor(extract(epoch from (now() - rec.check_in_at)) / 60)::int;
      if worked < dur / 2 then st := 'half_day'; else ot := greatest(0, worked - dur); end if;
    end if;
    update attendance_records set check_out_at = now(), check_out_location = loc, status = st, overtime_minutes = ot where id = rec.id;
  else
    raise exception 'Unknown action';
  end if;
end;
$$ language plpgsql security definer set search_path = public;

-- ── Approvals (HR, or anyone above the employee in the reporting line) ─
create or replace function decide_correction(p_id uuid, p_decision text) returns void as $$
declare c attendance_corrections%rowtype; emp employees%rowtype; tz text; d date;
begin
  select * into c from attendance_corrections where id = p_id for update;
  select * into emp from employees where id = c.employee_id;
  if c.id is null or not (auth_admin_like(emp.company_id) or auth_is_manager_of(emp.id)) then raise exception 'Not allowed'; end if;
  if auth_owns_employee(emp.id) and not auth_has_company_role(emp.company_id, 'company_owner') then raise exception 'You cannot approve your own request'; end if;
  if c.status <> 'pending' or p_decision not in ('approved', 'rejected') then raise exception 'Request already decided'; end if;
  update attendance_corrections set status = p_decision where id = p_id;
  if p_decision = 'approved' and c.requested_check_in is not null then
    select coalesce((select timezone from company_settings where company_id = emp.company_id), 'Asia/Kolkata') into tz;
    d := (c.requested_check_in at time zone tz)::date;
    insert into attendance_records (company_id, employee_id, work_date, check_in_at, check_out_at, is_manual_entry, status)
    values (emp.company_id, emp.id, d, c.requested_check_in, c.requested_check_out, true, 'present')
    on conflict (employee_id, work_date) do update set check_in_at = excluded.check_in_at, check_out_at = excluded.check_out_at,
      is_manual_entry = true, status = 'present', late_minutes = 0;
  end if;
end;
$$ language plpgsql security definer set search_path = public;

create or replace function decide_leave(p_id uuid, p_decision text) returns void as $$
declare r leave_requests%rowtype;
begin
  select * into r from leave_requests where id = p_id for update;
  if r.id is null or not (auth_admin_like(r.company_id) or auth_is_manager_of(r.employee_id)) then raise exception 'Not allowed'; end if;
  if auth_owns_employee(r.employee_id) and not auth_has_company_role(r.company_id, 'company_owner') then raise exception 'You cannot approve your own leave'; end if;
  if r.status <> 'pending' or p_decision not in ('approved', 'rejected') then raise exception 'Request already decided'; end if;
  if is_month_locked(r.company_id, r.start_date) or is_month_locked(r.company_id, r.end_date) then raise exception 'That month is locked'; end if;
  update leave_requests set status = p_decision where id = p_id;
  if p_decision = 'approved' then
    insert into leave_balances (employee_id, leave_type_id, year, used, closing_balance)
    values (r.employee_id, r.leave_type_id, extract(year from r.start_date)::int, r.days, -r.days)
    on conflict (employee_id, leave_type_id, year) do update
      set used = leave_balances.used + r.days, closing_balance = leave_balances.closing_balance - r.days;
  end if;
end;
$$ language plpgsql security definer set search_path = public;

-- Biometric / bulk import. Rows: [{"code":"E1","date":"2026-12-01","in":"09:30","out":"18:30"}]
create or replace function import_punches(p_company uuid, p_rows jsonb) returns jsonb as $$
declare r jsonb; emp uuid; tz text; d date; tin timestamptz; tout timestamptz; n int := 0; errs jsonb := '[]';
begin
  if not auth_admin_like(p_company) then raise exception 'Not allowed'; end if;
  select coalesce((select timezone from company_settings where company_id = p_company), 'Asia/Kolkata') into tz;
  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      select id into emp from employees where company_id = p_company and employee_code = r->>'code';
      if emp is null then raise exception 'unknown employee code'; end if;
      d := (r->>'date')::date;
      tin := (d + (r->>'in')::time) at time zone tz;
      tout := case when coalesce(r->>'out', '') = '' then null else (d + (r->>'out')::time) at time zone tz end;
      if tout is not null and tout <= tin then tout := tout + interval '1 day'; end if;
      insert into attendance_records (company_id, employee_id, work_date, check_in_at, check_out_at, check_in_source, status)
      values (p_company, emp, d, tin, tout, 'biometric_import', 'present')
      on conflict (employee_id, work_date) do update set check_in_at = excluded.check_in_at,
        check_out_at = excluded.check_out_at, check_in_source = 'biometric_import', status = 'present';
      n := n + 1;
    exception when others then
      errs := errs || jsonb_build_object('row', r, 'error', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('imported', n, 'errors', errs);
end;
$$ language plpgsql security definer set search_path = public;

-- ── Payroll: the missing write policies, and an all-or-nothing save ─
create unique index if not exists one_regular_run_per_month on payroll_runs (company_id, period_start)
  where run_type = 'regular' and status not in ('draft', 'calculating', 'cancelled'); -- unfinished leftovers may coexist

create policy payslips_insert on payslips for insert with check (
  exists (select 1 from payroll_items pi join payroll_runs r on r.id = pi.payroll_run_id
          where pi.id = payroll_item_id and r.status in ('locked', 'paid') and auth_payroll_staff(r.company_id)));
drop policy if exists payslips_bucket_update on storage.objects;
create policy payslips_bucket_update on storage.objects for update using (
  bucket_id = 'payslips' and auth_payroll_staff((storage.foldername(name))[1]::uuid));
drop policy if exists payslips_bucket_read_staff on storage.objects;
create policy payslips_bucket_read_staff on storage.objects for select using (
  bucket_id = 'payslips' and auth_payroll_staff((storage.foldername(name))[1]::uuid));

create or replace function save_payroll_run(p_run uuid, p_items jsonb) returns void as $$
declare run payroll_runs%rowtype; it jsonb; item_id uuid; emp uuid;
begin
  select * into run from payroll_runs where id = p_run for update;
  if run.id is null or not auth_payroll_staff(run.company_id) then raise exception 'Not allowed'; end if;
  if run.status <> 'draft' then raise exception 'Only a draft run can be calculated'; end if;
  if run.run_type = 'regular' and not is_month_locked(run.company_id, run.period_start) then
    raise exception 'Lock attendance for this month first (Month End page)';
  end if;
  update payroll_runs set status = 'calculating' where id = p_run;
  delete from payroll_calculation_logs where payroll_run_id = p_run;
  delete from payroll_items where payroll_run_id = p_run; -- links to loans etc. are released by their FKs
  for it in select * from jsonb_array_elements(p_items) loop
    emp := (it->>'employee_id')::uuid;
    if not exists (select 1 from employees where id = emp and company_id = run.company_id) then raise exception 'Unknown employee'; end if;
    insert into payroll_items (payroll_run_id, employee_id, salary_structure_snapshot, gross_earnings, total_deductions, net_pay, lop_days)
    values (p_run, emp, it->'snapshot', (it->>'gross')::numeric, (it->>'total_deductions')::numeric, (it->>'net')::numeric, (it->>'lop_days')::numeric)
    returning id into item_id;
    insert into payroll_earnings (payroll_item_id, component_code, amount)
      select item_id, x->>'code', (x->>'amount')::numeric from jsonb_array_elements(it->'earnings') x;
    insert into payroll_deductions (payroll_item_id, component_code, amount)
      select item_id, x->>'code', (x->>'amount')::numeric from jsonb_array_elements(it->'deductions') x;
    insert into payroll_contributions (payroll_item_id, component_code, amount)
      select item_id, x->>'code', (x->>'amount')::numeric from jsonb_array_elements(it->'contributions') x;
    insert into payroll_calculation_logs (payroll_run_id, employee_id, rule_key, input_snapshot, output_snapshot, rule_version)
      select p_run, emp, x->>'ruleKey', x->'input', x->'output', 'FY2026-27' from jsonb_array_elements(it->'trace') x;
    update loan_repayments lr set payroll_item_id = item_id from loans l
      where lr.loan_id = l.id and l.employee_id = emp and lr.status = 'pending'
        and lr.id::text in (select jsonb_array_elements_text(it->'loan_repayment_ids'));
    update reimbursements set payroll_item_id = item_id where employee_id = emp and status = 'approved'
      and id::text in (select jsonb_array_elements_text(it->'reimbursement_ids'));
    update payroll_inputs set payroll_item_id = item_id where employee_id = emp
      and id::text in (select jsonb_array_elements_text(it->'input_ids'));
  end loop;
  update payroll_runs set status = 'calculated', calculated_at = now(), calculated_by = auth.uid() where id = p_run;
end;
$$ language plpgsql security definer set search_path = public;

alter table loan_repayments drop constraint if exists loan_repayments_payroll_item_id_fkey;
alter table loan_repayments add constraint loan_repayments_payroll_item_id_fkey
  foreign key (payroll_item_id) references payroll_items(id) on delete set null;

create or replace function settle_paid_run() returns trigger as $$
begin
  if new.status = 'paid' and old.status <> 'paid' then
    update loan_repayments set status = 'paid' where payroll_item_id in (select id from payroll_items where payroll_run_id = new.id);
    update reimbursements set status = 'paid' where payroll_item_id in (select id from payroll_items where payroll_run_id = new.id);
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;
create trigger trg_settle_paid_run after update of status on payroll_runs for each row execute function settle_paid_run();

create or replace function admin_upsert_employee_statutory_profile(p_employee_id uuid, p_pf_number text, p_uan text) returns void as $$
begin
  insert into employee_statutory_profiles (employee_id, pf_number, uan, updated_at)
  values (p_employee_id, nullif(p_pf_number, ''), nullif(p_uan, ''), now())
  on conflict (employee_id) do update set pf_number = coalesce(excluded.pf_number, employee_statutory_profiles.pf_number),
    uan = coalesce(excluded.uan, employee_statutory_profiles.uan), updated_at = now();
end;
$$ language plpgsql;

-- Full bank/PAN read for the bank file — server function only.
create or replace function admin_get_bank_accounts(p_company uuid, p_employee_ids uuid[], p_key text)
returns table (employee_id uuid, bank_name text, ifsc text, account_number text) as $$
  select b.employee_id, b.bank_name, b.ifsc, pgp_sym_decrypt(b.account_number_encrypted, p_key)
  from employee_bank_accounts b join employees e on e.id = b.employee_id
  where e.company_id = p_company and e.id = any (p_employee_ids) and b.is_primary;
$$ language sql;
revoke all on function admin_get_bank_accounts(uuid, uuid[], text) from public, anon, authenticated;
grant execute on function admin_get_bank_accounts(uuid, uuid[], text) to service_role;

create or replace function my_team(p_company uuid) returns table (id uuid, code text, name text) as $$
  select e.id, e.employee_code, coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), e.employee_code)
  from employees e left join employee_profiles p on p.employee_id = e.id
  where e.company_id = p_company and e.status <> 'exited' and auth_is_manager_of(e.id)
  order by 2;
$$ language sql stable security definer set search_path = public;

-- UNION (not UNION ALL) so a bad reporting loop cannot recurse forever.
create or replace function auth_is_manager_of(target_employee_id uuid) returns boolean as $$
  with recursive chain as (
    select id, manager_id from employees where id = target_employee_id
    union
    select e.id, e.manager_id from employees e join chain c on e.id = c.manager_id
  )
  select exists (select 1 from chain c join employees mgr on mgr.id = c.manager_id where mgr.auth_user_id = auth.uid());
$$ language sql stable security definer;

-- Workflow functions are for signed-in users only.
do $$
declare f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname in
    ('punch','decide_correction','decide_leave','import_punches','save_payroll_run','my_team','is_month_locked','is_off_day') loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
