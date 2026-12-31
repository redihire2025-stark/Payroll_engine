// The payroll sheet (salary register): one row per employee, one column per pay
// component, employee deductions and employer contributions. Pure.

export interface Line { code: string; amount: number }
export interface SheetItem {
  code: string;
  name: string;
  lopDays: number;
  gross: number;
  totalDeductions: number;
  net: number;
  earnings: Line[];
  deductions: Line[];
  contributions: Line[];
}
export interface Sheet {
  headers: string[];
  rows: (string | number)[][];
  totals: (string | number)[];
}

const LABELS: Record<string, string> = { epf: 'PF', esi: 'ESI', professional_tax: 'Prof. Tax', tds: 'TDS', lwf: 'LWF', LOAN_EMI: 'Loan EMI', INSURANCE: 'Insurance' };
const label = (code: string) => LABELS[code] ?? code;
// PF, ESI, PT and TDS always have a column, so a zero is visible rather than missing.
const STATUTORY = ['epf', 'esi', 'professional_tax', 'tds'];
const EMPLOYER = ['epf', 'esi'];

const codes = (items: SheetItem[], key: 'earnings' | 'deductions' | 'contributions', first: string[] = []) =>
  [...new Set([...first, ...items.flatMap((i) => i[key].map((l) => l.code))])];
const amount = (lines: Line[], code: string) => lines.filter((l) => l.code === code).reduce((s, l) => s + l.amount, 0);

export function buildPayrollSheet(items: SheetItem[]): Sheet {
  const earnings = codes(items, 'earnings');
  const deductions = codes(items, 'deductions', STATUTORY);
  const contributions = codes(items, 'contributions', EMPLOYER);
  const headers = [
    'Code', 'Employee', 'LOP Days',
    ...earnings.map(label), 'Gross',
    ...deductions.map(label), 'Total Deductions', 'Net Pay',
    ...contributions.map((c) => `Employer ${label(c)}`),
  ];
  const rows = [...items]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((i) => [
      i.code, i.name, i.lopDays,
      ...earnings.map((c) => amount(i.earnings, c)), i.gross,
      ...deductions.map((c) => amount(i.deductions, c)), i.totalDeductions, i.net,
      ...contributions.map((c) => amount(i.contributions, c)),
    ]);
  const totals = headers.map((_, col) =>
    col === 0 ? 'Total' : col === 1 ? '' : Math.round(rows.reduce((s, r) => s + Number(r[col]), 0) * 100) / 100
  );
  return { headers, rows, totals };
}
