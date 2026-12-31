import { describe, expect, it } from 'vitest';
import { escapeHtml, parseAccessRequest } from '../accessRequest';

const valid = { companyName: ' Acme ', contactName: 'Asha', email: 'Asha@Acme.in', phone: '+91 89777 87091', employeeCount: '12' };

describe('parseAccessRequest', () => {
  it('trims and normalises a valid request', () => {
    expect(parseAccessRequest(valid)).toEqual({
      company_name: 'Acme', contact_name: 'Asha', email: 'asha@acme.in', phone: '+91 89777 87091', employee_count: 12,
    });
  });
  it('rejects missing or malformed fields', () => {
    expect(() => parseAccessRequest({ ...valid, companyName: '' })).toThrow();
    expect(() => parseAccessRequest({ ...valid, email: 'nope' })).toThrow();
    expect(() => parseAccessRequest({ ...valid, phone: '12' })).toThrow();
  });
  it('escapes HTML for emails', () => {
    expect(escapeHtml('<a href="x">')).not.toContain('<');
  });
});
