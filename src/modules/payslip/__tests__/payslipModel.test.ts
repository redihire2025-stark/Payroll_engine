import { describe, it, expect } from 'vitest';
import { buildPayslipModel, amountInWords } from '../payslipModel';

const month = (pt: number) => ({
  earnings: [{ code: 'BASIC', amount: 43750 }, { code: 'HRA', amount: 21875 }],
  deductions: [{ code: 'epf', amount: 5250 }, ...(pt ? [{ code: 'professional_tax', amount: pt }] : [])],
});

describe('payslip model', () => {
  const m = buildPayslipModel({
    company: { name: 'Zed', state: 'Kerala', logoUrl: null },
    employee: { name: 'Gaurav', code: '43521', designation: 'Editor', dateOfJoining: '2020-06-30', dateOfExit: null, pfNumber: null, uan: null },
    periodStart: '2024-03-01', periodEnd: '2024-03-31', paidAt: '2024-03-29T06:00:00Z',
    lopDays: 0, grossEarnings: 65625, totalDeductions: 5250, netPay: 60375,
    current: month(0), previous: [month(0), month(1250)],
  });

  it('totals the year to date and keeps a line that is zero this month', () => {
    expect(m.earnings[0]).toEqual({ label: 'Basic', amount: 43750, ytd: 131250 });
    expect(m.deductions[1]).toEqual({ label: 'Professional Tax', amount: 0, ytd: 1250 });
  });

  it('prints dates, days and words like the reference', () => {
    expect(m.month).toBe('March 2024');
    expect(m.paidDays).toBe(31);
    expect(m.summary[5]).toEqual(['Pay Date', '29/03/2024']);
    expect(amountInWords(77000)).toBe('Indian Rupee Seventy-Seven Thousand Only');
  });
});
