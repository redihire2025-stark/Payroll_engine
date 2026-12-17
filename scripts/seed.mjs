// Creates a demo company with five sign-ins. Safe to run again.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... SEED_PASSWORD='choose-one' npm run seed
//
// No password is stored in this repository. Run it against a test project.
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_SERVICE_ROLE_KEY, SEED_PASSWORD } = process.env;
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const domain = process.env.SEED_EMAIL_DOMAIN || 'example.com';
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !SEED_PASSWORD || SEED_PASSWORD.length < 10) {
  console.error('Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SEED_PASSWORD (10+ characters).');
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

async function run(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}
/** Returns the matching row's id, inserting it first if there is none. */
async function ensure(table, match, extra = {}) {
  const found = await run(db.from(table).select('*').match(match).limit(1));
  if (found.length) return found[0].id;
  return (await run(db.from(table).insert({ ...match, ...extra }).select().single())).id;
}

const PEOPLE = [
  // key, role, first, last, code, reports to, designation, monthly basic
  ['admin', 'company_owner', 'Asha', 'Admin', 'EMP001', null, 'Director', 90000],
  ['hr', 'hr_admin', 'Harish', 'HR', 'EMP002', 'admin', 'HR Manager', 45000],
  ['manager', 'manager', 'Meera', 'Manager', 'EMP003', 'admin', 'Engineering Manager', 70000],
  ['teamlead', 'team_lead', 'Tarun', 'Lead', 'EMP004', 'manager', 'Team Lead', 50000],
  ['employee', 'employee', 'Esha', 'Employee', 'EMP005', 'teamlead', 'Software Engineer', 24000],
];

const companyId = await ensure('companies', { slug: 'demo-company' }, { name: 'Demo Company', legal_name: 'Demo Company Pvt Ltd', state: 'Karnataka' });
if (!(await run(db.from('company_settings').select('company_id').eq('company_id', companyId))).length) {
  await run(db.from('company_settings').insert({ company_id: companyId }));
}
const branchId = await ensure('branches', { company_id: companyId, name: 'Head Office' });
const departmentId = await ensure('departments', { company_id: companyId, name: 'Engineering' });
const shiftId = await ensure('shifts', { company_id: companyId, name: 'General' }, { start_time: '09:30', end_time: '18:30', grace_minutes: 15 });

const leaveTypes = [];
for (const [code, name, paid, quota, encashable] of [['CL', 'Casual Leave', true, 12, false], ['SL', 'Sick Leave', true, 10, false], ['EL', 'Earned Leave', true, 15, true], ['LOP', 'Unpaid Leave', false, 0, false]]) {
  const id = await ensure('leave_types', { company_id: companyId, code }, { name, is_paid: paid });
  await ensure('leave_policies', { company_id: companyId, leave_type_id: id }, { annual_quota: quota, encashable, effective_from: '2026-01-01' });
  leaveTypes.push({ id, quota });
}
for (const [name, date] of [['Republic Day', '2027-01-26'], ['Christmas', '2026-12-25'], ['Independence Day', '2027-08-15'], ['Gandhi Jayanti', '2027-10-02']]) {
  await ensure('holidays', { company_id: companyId, date }, { name });
}

const component = {};
for (const [code, name] of [['BASIC', 'Basic'], ['HRA', 'House Rent Allowance'], ['SPECIAL', 'Special Allowance']]) {
  component[code] = await ensure('salary_components', { company_id: companyId, code }, { name, type: 'earning', calculation_type: code === 'HRA' ? 'percentage_of' : 'fixed' });
}

async function authUser(email) {
  for (let page = 1; ; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    const found = data.users.find((u) => u.email === email);
    if (found) return { id: found.id, existed: true };
    if (data.users.length < 200) break;
  }
  const { data, error } = await db.auth.admin.createUser({ email, password: SEED_PASSWORD, email_confirm: true });
  if (error) throw new Error(error.message);
  return { id: data.user.id, existed: false };
}

const employeeIds = {};
for (const [key, role, first, last, code, boss, title, basic] of PEOPLE) {
  const email = `${key}@${domain}`;
  const user = await authUser(email);
  if (user.existed) {
    // never take over an account that belongs to another company
    const roles = await run(db.from('user_company_roles').select('company_id').eq('user_id', user.id));
    if (roles.some((r) => r.company_id !== companyId)) throw new Error(`${email} already belongs to another company. Set SEED_EMAIL_DOMAIN.`);
  }
  await run(db.from('platform_users').upsert({ id: user.id, email, full_name: `${first} ${last}`, must_change_password: false }));
  const designationId = await ensure('designations', { company_id: companyId, title });
  const employeeId = await ensure('employees', { company_id: companyId, employee_code: code }, {
    auth_user_id: user.id, branch_id: branchId, department_id: departmentId, designation_id: designationId,
    manager_id: boss ? employeeIds[boss] : null, date_of_joining: '2025-04-01',
  });
  employeeIds[key] = employeeId;
  await run(db.from('employee_profiles').upsert({ employee_id: employeeId, first_name: first, last_name: last }));
  await ensure('user_company_roles', { user_id: user.id, company_id: companyId, role }, { employee_id: employeeId });
  await ensure('shift_assignments', { employee_id: employeeId }, { shift_id: shiftId, effective_from: '2025-04-01' });

  const structureId = await ensure('salary_structures', { company_id: companyId, name: `${title} structure` }, { status: 'active' });
  await ensure('salary_structure_components', { salary_structure_id: structureId, salary_component_id: component.BASIC }, { value_type: 'amount', value: basic, sequence: 1 });
  await ensure('salary_structure_components', { salary_structure_id: structureId, salary_component_id: component.HRA }, { value_type: 'percentage', value: 40, percentage_of_component_id: component.BASIC, sequence: 2 });
  await ensure('salary_structure_components', { salary_structure_id: structureId, salary_component_id: component.SPECIAL }, { value_type: 'amount', value: Math.round(basic * 0.2), sequence: 3 });
  await ensure('employee_salary_assignments', { employee_id: employeeId }, { salary_structure_id: structureId, annual_ctc: Math.round(basic * 1.6 * 12), effective_from: '2025-04-01' });

  for (const { id, quota } of leaveTypes) {
    await ensure('leave_balances', { employee_id: employeeId, leave_type_id: id, year: new Date().getFullYear() }, { accrued: quota, closing_balance: quota });
  }
  console.log(`${role.padEnd(14)} ${email}${user.existed ? '  (already existed, password unchanged)' : ''}`);
}
console.log('\nDone. Sign in with the emails above and the password you set in SEED_PASSWORD.');
