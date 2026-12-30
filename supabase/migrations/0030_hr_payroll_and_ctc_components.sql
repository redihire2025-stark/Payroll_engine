-- HR Admin prepares payroll: create, calculate and send for review.
-- Approving, locking and marking paid stay with owner / company admin / payroll admin.
create policy payroll_runs_hr_insert on payroll_runs for insert with check (
  auth_has_company_role(company_id, 'hr_admin') and status = 'draft');
create policy payroll_runs_hr_update on payroll_runs for update using (
  auth_has_company_role(company_id, 'hr_admin') and status in ('draft', 'calculating', 'calculated'))
  with check (
  auth_has_company_role(company_id, 'hr_admin') and status in ('draft', 'calculating', 'calculated', 'under_review'));

create or replace function auth_can_calculate_payroll(c uuid) returns boolean as $$
  select auth_payroll_staff(c) or auth_has_company_role(c, 'hr_admin');
$$ language sql stable security definer;

-- Same function as 0027; only the permission check changes.
do $do$
declare def text := pg_get_functiondef('save_payroll_run(uuid,jsonb)'::regprocedure);
begin
  if position('not auth_payroll_staff(run.company_id)' in def) = 0 then raise exception 'save_payroll_run has changed'; end if;
  execute replace(def, 'not auth_payroll_staff(run.company_id)', 'not auth_can_calculate_payroll(run.company_id)');
end $do$;

-- Calculated figures are written only by save_payroll_run. These policies let
-- admins (including HR) edit them directly, even on an approved run.
drop policy if exists payroll_earnings_write on payroll_earnings;
drop policy if exists payroll_deductions_write on payroll_deductions;
drop policy if exists payroll_contributions_write on payroll_contributions;
drop policy if exists payroll_adjustments_all on payroll_adjustments;
drop policy if exists payroll_calculation_logs_all on payroll_calculation_logs;
create policy payroll_adjustments_select on payroll_adjustments for select using (
  exists (select 1 from payroll_items pi join payroll_runs r on r.id = pi.payroll_run_id
          where pi.id = payroll_item_id and auth_can_calculate_payroll(r.company_id)));
create policy payroll_calculation_logs_select on payroll_calculation_logs for select using (
  exists (select 1 from payroll_runs r where r.id = payroll_run_id and auth_can_calculate_payroll(r.company_id)));

-- Calculating records a background job; payroll admins could not insert one.
create policy background_jobs_payroll on background_jobs for all using (auth_payroll_staff(company_id))
  with check (auth_payroll_staff(company_id));

-- Salary components that follow the CTC.
alter table salary_structure_components drop constraint if exists salary_structure_components_value_type_check;
alter table salary_structure_components add constraint salary_structure_components_value_type_check
  check (value_type in ('amount', 'percentage', 'ctc_percentage', 'balance'));
