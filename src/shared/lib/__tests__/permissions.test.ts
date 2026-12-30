import { describe, expect, it } from 'vitest';
import { canEditEmployees, canPreparePayroll, canReleasePayroll, consoleName } from '../permissions';

describe('role permissions', () => {
  it('lets HR edit employees and prepare payroll, not release it', () => {
    expect(canEditEmployees(['hr_admin'])).toBe(true);
    expect(canPreparePayroll(['hr_admin'])).toBe(true);
    expect(canReleasePayroll(['hr_admin'])).toBe(false);
  });
  it('lets the owner do both', () => {
    expect(canEditEmployees(['company_owner'])).toBe(true);
    expect(canReleasePayroll(['company_owner'])).toBe(true);
  });
  it('names the console by role', () => {
    expect(consoleName(['hr_admin'])).toBe('HR Console');
    expect(consoleName(['company_owner'])).toBe('Admin Console');
  });
});
