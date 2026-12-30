import { describe, expect, it } from 'vitest';
import { buildPayrollSheet, type SheetItem } from '../sheet';

const item = (code: string, basic: number, pf: number): SheetItem => ({
  code, name: code, lopDays: 0, gross: basic, totalDeductions: pf, net: basic - pf,
  earnings: [{ code: 'BASIC', amount: basic }],
  deductions: pf ? [{ code: 'epf', amount: pf }] : [],
  contributions: pf ? [{ code: 'epf', amount: pf }] : [],
});

describe('buildPayrollSheet', () => {
  const sheet = buildPayrollSheet([item('E2', 20000, 0), item('E1', 10000, 1200)]);
  const col = (h: string) => sheet.headers.indexOf(h);

  it('shows statutory columns even when nothing was deducted', () => {
    for (const h of ['PF', 'ESI', 'Prof. Tax', 'TDS', 'Employer PF', 'Employer ESI']) expect(col(h)).toBeGreaterThan(-1);
  });
  it('sorts by code and totals each money column', () => {
    expect(sheet.rows.map((r) => r[0])).toEqual(['E1', 'E2']);
    expect(sheet.totals[col('Gross')]).toBe(30000);
    expect(sheet.totals[col('PF')]).toBe(1200);
    expect(sheet.totals[col('Net Pay')]).toBe(28800);
  });
});
