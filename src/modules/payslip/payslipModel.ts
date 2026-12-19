// Turns payroll rows into exactly what the payslip prints. No I/O, so it can be tested.
import { numberToWordsINR } from '@/shared/lib/format';
import { componentLabel } from './payslipFormat';

export interface PayslipLine { label: string; amount: number; ytd: number }

export interface PayslipModel {
  companyName: string;
  companyLocation: string;
  logoUrl: string | null;
  /** Logo width / height, when known. */
  logoRatio?: number;
  month: string;
  summary: [string, string][];
  paidDays: number;
  lopDays: number;
  pfNumber: string;
  uan: string;
  earnings: PayslipLine[];
  deductions: PayslipLine[];
  grossEarnings: number;
  totalDeductions: number;
  netPay: number;
  amountInWords: string;
}

export interface PayslipComponent { code: string; amount: number }

export interface PayslipSource {
  company: { name: string; state: string | null; logoUrl: string | null };
  employee: { name: string; code: string; designation: string | null; dateOfJoining: string | null; dateOfExit: string | null; pfNumber: string | null; uan: string | null };
  periodStart: string;
  periodEnd: string;
  paidAt: string | null;
  lopDays: number;
  grossEarnings: number;
  totalDeductions: number;
  netPay: number;
  current: { earnings: PayslipComponent[]; deductions: PayslipComponent[] };
  /** Earlier payslips of the same financial year. */
  previous: { earnings: PayslipComponent[]; deductions: PayslipComponent[] }[];
}

const ORDER = ['BASIC', 'HRA', 'epf', 'esi', 'professional_tax', 'tds'];
const rank = (code: string) => (ORDER.includes(code) ? ORDER.indexOf(code) : ORDER.length);

function lines(current: PayslipComponent[], previous: PayslipComponent[][]): PayslipLine[] {
  const totals = new Map<string, { amount: number; ytd: number }>();
  const add = (list: PayslipComponent[], isCurrent: boolean) => {
    for (const { code, amount } of list) {
      const t = totals.get(code) ?? { amount: 0, ytd: 0 };
      if (isCurrent) t.amount += amount;
      t.ytd += amount;
      totals.set(code, t);
    }
  };
  add(current, true);
  previous.forEach((p) => add(p, false));
  return [...totals]
    .filter(([, t]) => t.amount !== 0 || t.ytd !== 0)
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([code, t]) => ({ label: componentLabel(code), ...t }));
}

const dmy = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');

/** Calendar days the employee was on the rolls in the period, less loss of pay. */
function paidDays(s: PayslipSource): number {
  const { dateOfJoining, dateOfExit } = s.employee;
  const from = dateOfJoining && dateOfJoining > s.periodStart ? dateOfJoining : s.periodStart;
  const to = dateOfExit && dateOfExit < s.periodEnd ? dateOfExit : s.periodEnd;
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  return Math.max(0, days - s.lopDays);
}

export function amountInWords(amount: number): string {
  const words = numberToWordsINR(amount).replace(/(Twenty|Thirty|Forty|Fifty|Sixty|Seventy|Eighty|Ninety) (?=One|Two|Three|Four|Five|Six|Seven|Eight|Nine)/g, '$1-');
  return `Indian Rupee ${words} Only`;
}

export function buildPayslipModel(s: PayslipSource): PayslipModel {
  const month = new Date(`${s.periodStart.slice(0, 7)}-15T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const paidOn = s.paidAt ? new Date(s.paidAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : s.periodEnd;
  return {
    companyName: s.company.name,
    companyLocation: [s.company.state, 'India'].filter(Boolean).join(' '),
    logoUrl: s.company.logoUrl,
    month,
    summary: [
      ['Employee Name', s.employee.name],
      ['Designation', s.employee.designation ?? '-'],
      ['Employee ID', s.employee.code],
      ['Date of Joining', s.employee.dateOfJoining ? dmy(s.employee.dateOfJoining) : '-'],
      ['Pay Period', month],
      ['Pay Date', dmy(paidOn)],
    ],
    paidDays: paidDays(s),
    lopDays: s.lopDays,
    pfNumber: s.employee.pfNumber || '-',
    uan: s.employee.uan || '-',
    earnings: lines(s.current.earnings, s.previous.map((p) => p.earnings)),
    deductions: lines(s.current.deductions, s.previous.map((p) => p.deductions)),
    grossEarnings: s.grossEarnings,
    totalDeductions: s.totalDeductions,
    netPay: s.netPay,
    amountInWords: amountInWords(s.netPay),
  };
}
