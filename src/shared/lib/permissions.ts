// What each role is offered on screen. The database (RLS) is what enforces it;
// these lists mirror the policies so nobody is shown an action that will be refused.
import type { Role } from './session';

const EMPLOYEE_EDITORS: Role[] = ['company_owner', 'company_admin', 'hr_admin'];
const PAYROLL_PROCESSORS: Role[] = ['company_owner', 'company_admin', 'payroll_admin'];

const has = (roles: Role[], allowed: Role[]) => roles.some((r) => allowed.includes(r));

export const canEditEmployees = (roles: Role[]) => has(roles, EMPLOYEE_EDITORS);
// HR prepares a run (create, calculate, send for review); it cannot approve it.
export const canPreparePayroll = (roles: Role[]) => has(roles, [...PAYROLL_PROCESSORS, 'hr_admin']);
export const canReleasePayroll = (roles: Role[]) => has(roles, PAYROLL_PROCESSORS);

const CONSOLE_NAMES: Partial<Record<Role, string>> = {
  hr_admin: 'HR Console',
  payroll_admin: 'Payroll Console',
  finance: 'Finance Console',
  recruiter: 'Recruitment Console',
  performance_admin: 'Performance Console',
};
export const consoleName = (roles: Role[]) => CONSOLE_NAMES[roles[0]] ?? 'Admin Console';
