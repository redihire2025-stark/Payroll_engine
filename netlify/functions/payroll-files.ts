// Builds the bank transfer, PF ECR and ESI files for an approved run. Runs
// with the service role because full account numbers are only decryptable
// server-side, and only for payroll staff of that company.
import type { Handler } from '@netlify/functions';
import { getSupabaseAdmin } from './_shared/supabaseAdmin';
import { requireAuthenticatedUser } from './_shared/auth';
import { json } from './_shared/http';
import { errorMessage } from './_shared/errors';
import * as XLSX from 'xlsx';
import { csv, ecrText, esiRows } from '../../src/modules/payroll/exports';
import { pfCeilingFor } from '../../src/modules/payroll/rules/statutory';

const PAYROLL_ROLES = ['company_owner', 'company_admin', 'payroll_admin'];
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const handler: Handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return json({ ok: true });
  if (event.httpMethod !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const userId = await requireAuthenticatedUser(event);
    const { runId, kind } = JSON.parse(event.body || '{}') as { runId?: string; kind?: 'bank' | 'pf' | 'esi' };
    if (!runId || !['bank', 'pf', 'esi'].includes(kind ?? '')) return json({ error: 'runId and kind are required' });
    const admin = getSupabaseAdmin();

    const { data: run, error: runErr } = await admin.from('payroll_runs').select('company_id, period_start, period_end, status').eq('id', runId).single();
    if (runErr) throw runErr;
    const { data: roles } = await admin.from('user_company_roles').select('role').eq('user_id', userId).eq('company_id', run.company_id);
    if (!(roles ?? []).some((r) => PAYROLL_ROLES.includes(r.role as string))) throw new Error('You do not have permission to download payroll files.');
    if (!['approved', 'locked', 'paid'].includes(run.status)) throw new Error('Approve the payroll run first.');

    const { data: items, error } = await admin
      .from('payroll_items')
      .select('employee_id, gross_earnings, net_pay, lop_days, salary_structure_snapshot, payroll_earnings(component_code, amount), payroll_deductions(component_code, amount), payroll_contributions(component_code, amount), employees(employee_code, date_of_exit, employee_profiles(first_name, last_name), employee_statutory_profiles(uan, esi_number))')
      .eq('payroll_run_id', runId);
    if (error) throw error;
    const one = (v: any) => (Array.isArray(v) ? v[0] : v); // eslint-disable-line @typescript-eslint/no-explicit-any
    const rows = ((items ?? []) as Row[]).map((i) => {
      const e = one(i.employees) as Row;
      const p = one(e.employee_profiles) as Row | undefined;
      const s = one(e.employee_statutory_profiles) as Row | undefined;
      const summary = i.salary_structure_snapshot?.summary;
      return {
        item: i,
        // Reimbursed expenses are not wages for PF or ESI.
        wages: Number(i.gross_earnings) - (i.payroll_earnings as Row[]).filter((x) => x.component_code === 'REIMBURSEMENT').reduce((s, x) => s + Number(x.amount), 0),
        code: e.employee_code as string,
        name: [p?.first_name, p?.last_name].filter(Boolean).join(' ') || (e.employee_code as string),
        uan: (s?.uan as string) ?? '',
        esiNumber: (s?.esi_number as string) ?? '',
        exitedOn: (e.date_of_exit as string) ?? null,
        days: Number(summary?.payableDays ?? 0),
        amount: (list: string, key: string) => Number((i[list] as Row[]).find((x) => x.component_code === key)?.amount ?? 0),
      };
    });
    const missing: string[] = [];
    let content = '';
    let filename = '';
    let encoding: 'text' | 'base64' = 'text';
    const month = String(run.period_start).slice(0, 7);

    if (kind === 'bank') {
      const key = process.env.BANK_DETAILS_ENCRYPTION_KEY;
      if (!key) throw new Error('BANK_DETAILS_ENCRYPTION_KEY is not configured on the server.');
      const { data: accounts, error: bankErr } = await admin.rpc('admin_get_bank_accounts', { p_company: run.company_id, p_employee_ids: rows.map((r) => r.item.employee_id), p_key: key });
      if (bankErr) throw bankErr;
      const byId = new Map(((accounts ?? []) as Row[]).map((a) => [a.employee_id, a]));
      const out: (string | number)[][] = [['Employee Code', 'Beneficiary Name', 'Account Number', 'IFSC', 'Amount', 'Remarks']];
      for (const r of rows) {
        const a = byId.get(r.item.employee_id);
        if (!a) missing.push(`${r.name}: no bank account`);
        else if (Number(r.item.net_pay) > 0) out.push([r.code, r.name, a.account_number, a.ifsc, Number(r.item.net_pay), `Salary ${month}`]);
      }
      content = csv(out);
      filename = `bank-${month}.csv`;
    } else if (kind === 'pf') {
      const members = rows.filter((r) => r.amount('payroll_deductions', 'epf') > 0);
      members.filter((r) => !r.uan).forEach((r) => missing.push(`${r.name}: no UAN`));
      content = ecrText(members.filter((r) => r.uan).map((r) => {
        const employeePf = r.amount('payroll_deductions', 'epf');
        return { uan: r.uan, name: r.name, gross: r.wages, pfWage: Math.round(employeePf / 0.12), employeePf, ncpDays: Number(r.item.lop_days) };
      }), pfCeilingFor(String(run.period_start), String(run.period_end)));
      filename = `pf-ecr-${month}.txt`;
    } else {
      const members = rows.filter((r) => r.amount('payroll_contributions', 'esi') > 0 || (r.days === 0 && r.esiNumber));
      const valid = members.filter((r) => /^\d{10}$/.test(r.esiNumber));
      members.filter((r) => !/^\d{10}$/.test(r.esiNumber)).forEach((r) => missing.push(`${r.name}: no 10-digit ESI number`));
      const sheet = XLSX.utils.aoa_to_sheet(esiRows(valid.map((r) => ({ esiNumber: r.esiNumber, name: r.name, days: r.days, wages: r.wages, exitedOn: r.exitedOn }))));
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, 'Sheet1');
      content = XLSX.write(book, { type: 'base64', bookType: 'biff8' }) as string;
      encoding = 'base64';
      filename = `esi-${month}.xls`;
    }
    return json({ filename, content, encoding, missing });
  } catch (err) {
    return json({ error: errorMessage(err) }, 500);
  }
};
