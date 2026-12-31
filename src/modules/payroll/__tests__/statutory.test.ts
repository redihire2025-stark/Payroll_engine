import { calculateEpf } from '../rules/epf';
import { epfDefaultFor, pfCeilingFor } from '../rules/statutory';
import { describe, it, expect } from 'vitest';
import { calculateTds } from '../rules/tds';
import { calculateProfessionalTax } from '../rules/professionalTax';
import { NEW_REGIME, OLD_REGIME, professionalTaxFor } from '../rules/statutory';
import { summarisePeriod, monthsRemainingInFy, type PeriodInput } from '../period';
import { calculatePayrollItem } from '../engine/pipeline';
import { gratuity, completedYears, leaveEncashment } from '../fnf';
import { csv, ecrText, esiRows } from '../exports';
import { premiumsFor } from '@/modules/insurance/insuranceService';
import { dueDate } from '@/modules/compliance/complianceService';
import { parsePunchCsv } from '@/modules/attendance/punchCsv';

const tax = (income: number, config = NEW_REGIME) =>
  calculateTds({ projectedAnnualTaxableIncome: income, monthsRemainingInYear: 12, tdsAlreadyDeductedThisYear: 0 }, config).trace.annualTax;

describe('income tax', () => {
  it('is zero up to ₹12.75 lakh salary in the new regime', () => {
    expect(tax(1200000)).toBe(0);
    expect(tax(1275000)).toBe(0);
  });
  it('gives marginal relief just above the rebate limit', () => {
    expect(tax(1285000)).toBe(10400); // ₹10,000 over, plus 4% cess
  });
  it('uses slabs beyond the relief zone', () => {
    // taxable 17,00,000: 20k + 40k + 60k + 20k = 1,40,000, +4%
    expect(tax(1775000)).toBe(145600);
  });
  it('applies the old regime rebate', () => {
    expect(tax(550000, OLD_REGIME)).toBe(0);
    expect(tax(1050000, OLD_REGIME)).toBe(117000);
  });
  it('limits surcharge just above ₹50 lakh', () => {
    const below = tax(5000000 + 75000) as number;
    const above = tax(5010000 + 75000) as number;
    expect(above - below).toBeLessThanOrEqual(10400);
  });
});

describe('Karnataka professional tax', () => {
  const config = professionalTaxFor('Karnataka')!;
  const pt = (grossWage: number, month: number) => calculateProfessionalTax({ grossWage, month }, config).employeeAmount;
  it('starts at ₹25,000 with ₹300 in February', () => {
    expect([pt(24999, 1), pt(25000, 1), pt(25000, 2), pt(20000, 2)]).toEqual([0, 200, 300, 0]);
  });
  it('is not applied to unknown states', () => expect(professionalTaxFor('Goa')).toBeNull());
});

const base: PeriodInput = {
  start: '2026-12-01', end: '2026-12-31', joinedOn: '2025-01-01', exitedOn: null,
  weeklyOffs: [0, 6], holidays: new Set(['2026-12-25']), roster: new Map(), attendance: new Map(), leaves: [],
};

describe('pay period', () => {
  it('counts absent, half day and unpaid leave, but not paid leave, weekends or holidays', () => {
    const s = summarisePeriod({
      ...base,
      attendance: new Map([['2026-12-01', 'absent'], ['2026-12-02', 'half_day'], ['2026-12-05', 'absent']]),
      leaves: [{ start: '2026-12-03', end: '2026-12-03', paid: false }, { start: '2026-12-04', end: '2026-12-04', paid: true }],
    });
    expect(s.lopDays).toBe(2.5);
    expect(s.paidLeave).toBe(1);
    expect(s.workingDays).toBe(22);
  });
  it('pays a mid-month joiner from the joining date', () => {
    expect(summarisePeriod({ ...base, joinedOn: '2026-12-16' }).payableDays).toBe(16);
  });
  it('lets the roster override a weekend', () => {
    expect(summarisePeriod({ ...base, roster: new Map([['2026-12-05', false]]) }).workingDays).toBe(23);
  });
  it('counts months left in the financial year', () => {
    expect([monthsRemainingInFy('2026-04-30'), monthsRemainingInFy('2026-12-31'), monthsRemainingInFy('2027-03-31')]).toEqual([12, 4, 1]);
  });
});

describe('settlement and files', () => {
  it('pays gratuity only from five years', () => {
    expect(completedYears('2020-01-01', '2026-12-31')).toBe(7);
    expect(gratuity(26000, '2023-01-01', '2026-12-31')).toBe(0);
    expect(gratuity(26000, '2020-01-01', '2025-01-01')).toBe(75000);
    expect(leaveEncashment(30000, 10)).toBe(10000);
  });
  it('splits PF into pension and provident fund', () => {
    expect(ecrText([{ uan: '100', name: 'A B', gross: 30000, pfWage: 15000, employeePf: 1800, ncpDays: 0 }], 15000)).toBe('100#~#A B#~#30000#~#15000#~#15000#~#15000#~#1800#~#1250#~#550#~#0#~#0');
  });
  it('uses the 25,000 pension ceiling after September 2026', () => {
    expect(pfCeilingFor('2026-10-01', '2026-10-31')).toBe(25000);
    expect(ecrText([{ uan: '100', name: 'A', gross: 60000, pfWage: 25000, employeePf: 3000, ncpDays: 0 }], 25000)).toContain('#~#25000#~#25000#~#25000#~#3000#~#2083#~#917#~#');
  });
  it('picks the PF ceiling by wage month and splits September 2026', () => {
    const pf = (basic: number, start: string, end: string) => calculateEpf({ basicPlusDa: basic }, epfDefaultFor(start, end)).employeeAmount;
    expect(pf(40000, '2026-08-01', '2026-08-31')).toBe(1800);
    expect(pf(40000, '2026-10-01', '2026-10-31')).toBe(3000);
    expect(pf(20000, '2026-09-01', '2026-09-30')).toBe(2080); // EPFO FAQ example
    expect(pf(12000, '2026-09-01', '2026-09-30')).toBe(1440);
  });
  it('builds the ESI upload rows as text, with a reason only for zero days', () => {
    const [, worked, left] = esiRows([
      { esiNumber: '1234567890', name: 'A. B-C', days: 29.5, wages: 18000.4, exitedOn: null },
      { esiNumber: '1234567891', name: 'D E', days: 0, wages: 0, exitedOn: '2026-11-05' },
    ]);
    expect(worked).toEqual(['1234567890', 'A B C', '30', '18000', '0', '']);
    expect(left).toEqual(['1234567891', 'D E', '0', '0', '2', '05/11/2026']);
  });
  it('deducts premiums only while a policy is in force', () => {
    const policy = { id: 'p', kind: 'health' as const, insurer: 'x', policyNumber: '1', startDate: '2026-04-01', endDate: '2026-10-15', sumInsured: 0 };
    const member = { id: 'm', policyId: 'p', employeeId: 'e', memberId: null, dependents: null, employeeMonthly: 500, employerMonthly: 0 };
    expect(premiumsFor([policy], [member], '2026-10-01', '2026-10-31').get('e')).toBe(500);
    expect(premiumsFor([policy], [member], '2026-11-01', '2026-11-30').size).toBe(0);
    expect(dueDate('2026-12-01')).toBe('2027-01-15');
  });
  it('neutralises spreadsheet formulas in CSV', () => expect(csv([['=1+1', -5]])).toBe("'=1+1,-5"));
  it('parses a device export', () => {
    const r = parsePunchCsv('code,date,in,out\nE1,2026-12-01,09:30,18:30\nbad');
    expect(r.rows).toHaveLength(1);
    expect(r.bad).toEqual([3]);
  });
});

describe('mid-year adoption', () => {
  it('deducts a twelfth of annual tax when earlier months have no records', () => {
    const r = calculatePayrollItem({
      employeeId: 'a', salaryComponents: [{ code: 'BASIC', name: 'Basic', type: 'earning', amount: 144000, isTaxable: true }],
      attendance: { workingDays: 31, presentDays: 31, paidLeaveDays: 0, lopDays: 0 }, otherDeductions: [],
      ruleSets: [{ ruleKey: 'tds', enabled: true, config: NEW_REGIME as unknown as Record<string, unknown> }],
      tax: { paidTaxableToDate: 0, tdsToDate: 0, monthsRemaining: 4, futureMonthly: 144000, assumedMonths: 8 },
    });
    expect(r.statutory[0].employeeAmount).toBe(11319);
  });
});
