import { supabase } from '@/shared/lib/supabaseClient';

export interface Filing { kind: 'pf' | 'esi'; month: string; reference: string; amount: number; paidOn: string }

export async function listFilings(companyId: string): Promise<Filing[]> {
  const { data, error } = await supabase.from('statutory_filings').select('kind, month, reference, amount, paid_on').eq('company_id', companyId);
  if (error) throw error;
  return (data ?? []).map((r) => ({ kind: r.kind, month: r.month, reference: r.reference, amount: Number(r.amount), paidOn: r.paid_on }));
}

export async function saveFiling(companyId: string, f: Filing): Promise<void> {
  const { error } = await supabase.from('statutory_filings').upsert(
    { company_id: companyId, kind: f.kind, month: f.month, reference: f.reference, amount: f.amount, paid_on: f.paidOn },
    { onConflict: 'company_id,kind,month' }
  );
  if (error) throw error;
}

/** Employee plus employer amounts in one run. PF admin and EDLI charges are added by the EPFO portal. */
export async function getRunTotals(runId: string): Promise<{ pf: number; esi: number }> {
  const { data, error } = await supabase
    .from('payroll_items')
    .select('payroll_deductions(component_code, amount), payroll_contributions(component_code, amount)')
    .eq('payroll_run_id', runId);
  if (error) throw error;
  const total = { pf: 0, esi: 0 };
  for (const item of data ?? []) {
    for (const line of [...item.payroll_deductions, ...item.payroll_contributions]) {
      if (line.component_code === 'epf') total.pf += Number(line.amount);
      if (line.component_code === 'esi') total.esi += Number(line.amount);
    }
  }
  return total;
}

/** PF and ESI for a wage month are due on the 15th of the next month. */
export function dueDate(periodStart: string): string {
  const [y, m] = periodStart.split('-').map(Number);
  return new Date(Date.UTC(y, m, 15)).toISOString().slice(0, 10);
}
