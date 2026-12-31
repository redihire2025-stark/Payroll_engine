export interface AccessRequestInput {
  companyName?: unknown;
  contactName?: unknown;
  email?: unknown;
  phone?: unknown;
  employeeCount?: unknown;
}

export interface AccessRequest {
  company_name: string;
  contact_name: string;
  email: string;
  phone: string;
  employee_count: number | null;
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Validates the public request form; the same rules apply when Redihire adds a company by hand. */
export function parseAccessRequest(input: AccessRequestInput): AccessRequest {
  const company_name = text(input.companyName, 120);
  const contact_name = text(input.contactName, 80);
  const email = text(input.email, 160).toLowerCase();
  const phone = text(input.phone, 20);
  const count = Number(input.employeeCount);
  if (!company_name || !contact_name) throw new Error('Company name and your name are required.');
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) throw new Error('Enter a valid email address.');
  if (!/^\+?[\d\s-]{8,20}$/.test(phone)) throw new Error('Enter a valid phone number.');
  return { company_name, contact_name, email, phone, employee_count: Number.isInteger(count) && count > 0 && count <= 100000 ? count : null };
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
