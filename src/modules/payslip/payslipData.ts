import { supabase } from '@/shared/lib/supabaseClient';
import { financialYearStart } from '@/modules/payroll/period';
import { buildPayslipModel, type PayslipModel, type PayslipComponent } from './payslipModel';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const one = (v: any): Row | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null)); // eslint-disable-line @typescript-eslint/no-explicit-any

const components = (rows: Row[] | null): PayslipComponent[] => (rows ?? []).map((r) => ({ code: r.component_code as string, amount: Number(r.amount) }));

/** Width / height of the logo image, so a wide banner logo gets a wide box. Undefined if it cannot be loaded. */
function measureLogo(url: string): Promise<number | undefined> {
  if (typeof Image === 'undefined') return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : undefined);
    img.onerror = () => resolve(undefined);
    img.src = url;
  });
}

/** Reads with the caller's own permissions: staff see anyone in their company, employees only themselves. */
export async function loadPayslipModel(runId: string, employeeId: string): Promise<PayslipModel | null> {
  const { data: run, error: runErr } = await supabase.from('payroll_runs').select('company_id, period_start, period_end, paid_at').eq('id', runId).maybeSingle();
  if (runErr) throw runErr;
  if (!run) return null;

  const [company, employee, history] = await Promise.all([
    supabase.from('companies').select('name, state, logo_url').eq('id', run.company_id).single(),
    supabase
      .from('employees')
      .select('employee_code, date_of_joining, date_of_exit, designations(title), employee_profiles(first_name, last_name), employee_statutory_profiles(pf_number, uan)')
      .eq('id', employeeId)
      .single(),
    supabase
      .from('payroll_items')
      .select('payroll_run_id, gross_earnings, total_deductions, net_pay, lop_days, payroll_earnings(component_code, amount), payroll_deductions(component_code, amount), payroll_runs!inner(company_id, period_start, status)')
      .eq('employee_id', employeeId),
  ]);
  if (company.error) throw company.error;
  if (employee.error) throw employee.error;
  if (history.error) throw history.error;

  const items = (history.data ?? []) as Row[];
  const item = items.find((i) => i.payroll_run_id === runId);
  if (!item) return null;

  const start = run.period_start as string;
  const fyStart = financialYearStart(run.period_end as string);
  const previous = items.filter((i) => {
    const r = one(i.payroll_runs)!;
    return i.payroll_run_id !== runId && r.company_id === run.company_id && ['locked', 'paid'].includes(r.status) && r.period_start >= fyStart && r.period_start <= start;
  });

  const e = employee.data as Row;
  const profile = one(e.employee_profiles);
  const statutory = one(e.employee_statutory_profiles);
  const logoUrl = company.data.logo_url as string | null;
  const model = buildPayslipModel({
    company: { name: company.data.name as string, state: company.data.state as string | null, logoUrl: company.data.logo_url as string | null },
    employee: {
      name: [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || (e.employee_code as string),
      code: e.employee_code as string,
      designation: one(e.designations)?.title ?? null,
      dateOfJoining: e.date_of_joining as string | null,
      dateOfExit: e.date_of_exit as string | null,
      pfNumber: statutory?.pf_number ?? null,
      uan: statutory?.uan ?? null,
    },
    periodStart: start,
    periodEnd: run.period_end as string,
    paidAt: run.paid_at as string | null,
    lopDays: Number(item.lop_days),
    grossEarnings: Number(item.gross_earnings),
    totalDeductions: Number(item.total_deductions),
    netPay: Number(item.net_pay),
    current: { earnings: components(item.payroll_earnings), deductions: components(item.payroll_deductions) },
    previous: previous.map((i) => ({ earnings: components(i.payroll_earnings), deductions: components(i.payroll_deductions) })),
  });
  return { ...model, logoRatio: logoUrl ? await measureLogo(logoUrl) : undefined };
}
