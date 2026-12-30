-- Employees could rewrite (or delete) their own profile row, including their
-- name and date of birth, by calling the API directly. No screen offers this.
-- Profile changes are for the company owner, company admin and HR admin;
-- reading your own profile is unchanged (employee_profiles_select).
drop policy if exists employee_profiles_write on employee_profiles;
create policy employee_profiles_write on employee_profiles for all using (
  exists (select 1 from employees e where e.id = employee_id and auth_admin_like(e.company_id))
) with check (
  exists (select 1 from employees e where e.id = employee_id and auth_admin_like(e.company_id))
);
