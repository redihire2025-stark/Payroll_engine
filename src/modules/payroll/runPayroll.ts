// Gathers what a pay period needs, runs the pure engine, and saves the whole
// run in one database transaction (save_payroll_run), so a failure can never
// leave a half-written run behind.

import { supabase } from '@/shared/lib/supabaseClient';
import { getCurrentSalaryAssignment, getStructureComponents } from '@/modules/salary/salaryService';
import { LWF_DEFAULT, lwfApplies, type LwfConfig } from './rules/lwf';
import { resolveAmounts } from '@/modules/salary/resolve';
import { calculatePayrollItem } from './engine/pipeline';
import type { PayrollCalculationInput, RuleConfig, SalaryComponentInput } from './engine/types';
import { financialYearFor } from '@/modules/tax/financialYear';
import { runAsJob } from '@/modules/jobs/jobService';
import { epfDefaultFor, ESI_DEFAULT, NEW_REGIME, OLD_REGIME, professionalTaxFor } from './rules/statutory';
import { financialYearStart, monthsRemainingInFy, summarisePeriod } from './period';
import { loadPeriodData } from './periodData';
import { gratuity, leaveEncashment } from './fnf';
import { listMembers, listPolicies, premiumsFor } from '@/modules/insurance/insuranceService';

async function loadConfiguredRules(companyId: string, periodEnd: string): Promise<Map<string, Record<string, unknown>>> {
  const { data, error } = await supabase
    .from('payroll_rule_sets')
    .select('company_id, rule_key, config')
    .or(`company_id.eq.${companyId},company_id.is.null`)
    .lte('effective_from', periodEnd)
    .or(`effective_to.is.null,effective_to.gte.${periodEnd}`)
    .order('effective_from');
  if (error) throw error;
  // platform rows first, company rows override them
  const rows = [...(data ?? [])].sort((a, b) => Number(Boolean(a.company_id)) - Number(Boolean(b.company_id)));
  return new Map(rows.map((r) => [r.rule_key as string, r.config as Record<string, unknown>]));
}

async function loadSalaryComponents(structureId: string, annualCtc: number): Promise<{ components: SalaryComponentInput[]; shortfall: number }> {
  const rows = await getStructureComponents(structureId);
  const { amounts, shortfall } = resolveAmounts(rows, annualCtc);
  const components = rows
    .map((r, i) => ({ r, amount: amounts[i] }))
    .filter(({ r }) => !r.isStatutory && (r.type === 'earning' || r.type === 'deduction'))
    .map(({ r, amount }) => ({ code: r.code, name: r.name, type: r.type as 'earning' | 'deduction', amount, isTaxable: r.isTaxable }));
  return { components, shortfall };
}

export interface CreatePayrollRunInput {
  companyId: string;
  periodStart: string;
  periodEnd: string;
  runType: 'regular' | 'off_cycle' | 'fnf';
  createdBy: string;
}

export async function createPayrollRun(input: CreatePayrollRunInput): Promise<string> {
  const { data, error } = await supabase
    .from('payroll_runs')
    .insert({
      company_id: input.companyId,
      period_start: input.periodStart,
      period_end: input.periodEnd,
      run_type: input.runType,
      status: 'draft',
      created_by: input.createdBy,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id as string;
}

export interface ExecuteResult {
  processed: number;
  skipped: { employeeId: string; reason: string }[];
  warnings: string[];
}

export async function executePayrollRun(runId: string, companyId: string): Promise<ExecuteResult> {
  return runAsJob(companyId, 'payroll_run', { runId }, () => executePayrollRunInner(runId, companyId));
}

type Row = Record<string, unknown>;
const must = <T>(res: { data: T | null; error: unknown }): T => {
  if (res.error) throw res.error;
  return res.data as T;
};

async function executePayrollRunInner(runId: string, companyId: string): Promise<ExecuteResult> {
  const run = must<Row>(await supabase.from('payroll_runs').select('period_start, period_end, status, run_type').eq('id', runId).single());
  if (run.status !== 'draft') throw new Error(`Cannot run a payroll already in "${run.status}" status.`);
  const start = run.period_start as string;
  const end = run.period_end as string;
  const runType = run.run_type as 'regular' | 'off_cycle' | 'fnf';
  const fy = financialYearFor(end);
  const month = Number(end.slice(5, 7));

  const [period, configured, company] = await Promise.all([
    loadPeriodData(companyId, start, end),
    loadConfiguredRules(companyId, end),
    supabase.from('companies').select('state').eq('id', companyId).single().then((r) => must<Row>(r)),
  ]);
  const ids = period.employees.map((e) => e.id);
  // Anything already attached to another run has been (or is about to be) paid there.
  const ownItems = new Set(must<Row[]>(await supabase.from('payroll_items').select('id').eq('payroll_run_id', runId)).map((r) => r.id));
  const free = (r: Row) => !r.payroll_item_id || ownItems.has(r.payroll_item_id);

  const openings = must<Row[]>(await supabase.from('payroll_opening_balances').select('employee_id, taxable_paid, tds_paid').eq('company_id', companyId).eq('financial_year', fy));
  const [inputs, loans, claims, declarations, priorRuns, balances] = await Promise.all([
    supabase.from('payroll_inputs').select('id, employee_id, kind, label, amount, taxable, payroll_item_id').eq('company_id', companyId).eq('month', start).then((r) => must<Row[]>(r)),
    supabase.from('loan_repayments').select('id, amount, payroll_item_id, loans!inner(employee_id, status)').eq('status', 'pending').lte('due_date', end).eq('loans.status', 'approved').then((r) => must<Row[]>(r)),
    supabase.from('reimbursements').select('id, employee_id, total_amount, payroll_item_id').eq('company_id', companyId).eq('status', 'approved').then((r) => must<Row[]>(r)),
    supabase.from('tax_declarations').select('employee_id, regime, tax_declaration_items(section, declared_amount, status)').eq('company_id', companyId).eq('financial_year', fy).then((r) => must<Row[]>(r)),
    supabase.from('payroll_items').select('employee_id, salary_structure_snapshot, payroll_deductions(component_code, amount), payroll_runs!inner(company_id, period_start, status, run_type)')
      .eq('payroll_runs.company_id', companyId).gte('payroll_runs.period_start', financialYearStart(end)).lte('payroll_runs.period_start', end)
      .neq('payroll_runs.status', 'cancelled').neq('payroll_run_id', runId).then((r) => must<Row[]>(r)),
    supabase.from('leave_balances').select('employee_id, closing_balance, leave_type_id').eq('year', Number(end.slice(0, 4))).in('employee_id', ids).then((r) => must<Row[]>(r)),
  ]);
  const encashableTypes = new Set(
    must<Row[]>(await supabase.from('leave_policies').select('leave_type_id').eq('company_id', companyId).eq('encashable', true)).map((r) => r.leave_type_id)
  );

  const ptConfig = configured.get('professional_tax') ?? professionalTaxFor(company.state as string | null);
  const warnings: string[] = [];
  if (!ptConfig) warnings.push('Professional tax not deducted: set the company state, or add a rule for your state.');

  const lwf = { ...LWF_DEFAULT, ...(configured.get('lwf') as Partial<LwfConfig> | undefined) };

  // Premiums come off the regular monthly run only.
  const premiums = runType === 'regular'
    ? premiumsFor(await listPolicies(companyId), await listMembers(companyId), start, end)
    : new Map<string, number>();

  const skipped: ExecuteResult['skipped'] = [];
  const items: Row[] = [];

  for (const employee of period.employees) {
    const exitsThisPeriod = Boolean(employee.exitedOn && employee.exitedOn >= start && employee.exitedOn <= end);
    if (employee.joinedOn > end || (employee.exitedOn && employee.exitedOn < start)) continue;
    if (runType === 'fnf' && !exitsThisPeriod) continue;
    if (runType === 'regular' && exitsThisPeriod) {
      skipped.push({ employeeId: employee.id, reason: 'Leaving this month: pay through a Full & Final run' });
      continue;
    }

    const oneOffs = inputs.filter((i) => i.employee_id === employee.id && free(i));
    if (runType === 'off_cycle' && oneOffs.length === 0) continue;

    const assignment = await getCurrentSalaryAssignment(employee.id, end);
    if (!assignment) {
      skipped.push({ employeeId: employee.id, reason: 'No salary structure assigned' });
      continue;
    }
    // Off-cycle pays only bonuses, arrears and deductions, never salary again.
    const structured = await loadSalaryComponents(assignment.salaryStructureId, assignment.annualCtc);
    if (runType !== 'off_cycle' && structured.shortfall > 0) {
      skipped.push({ employeeId: employee.id, reason: `${employee.name}: salary components exceed the CTC by ₹${structured.shortfall} a month` });
      continue;
    }
    const salary = runType === 'off_cycle' ? [] : structured.components;
    if (runType !== 'off_cycle' && salary.length === 0) {
      skipped.push({ employeeId: employee.id, reason: 'Salary structure has no components' });
      continue;
    }

    const summary = summarisePeriod(period.inputFor(employee));
    const lop = runType === 'off_cycle' ? 0 : summary.lopDays + summary.outsideEmploymentDays;
    const factor = Math.max(0, (summary.calendarDays - lop) / summary.calendarDays);
    // One-off amounts are not pro-rated, so salary is pro-rated before they are added.
    const prorated = salary.map((c) => (c.type === 'earning' ? { ...c, amount: Math.round(c.amount * factor) } : c));
    const components: SalaryComponentInput[] = [
      ...prorated,
      ...oneOffs.map((i) => ({ code: String(i.label).toUpperCase(), name: String(i.label), type: i.kind as 'earning' | 'deduction', amount: Number(i.amount), isTaxable: Boolean(i.taxable) })),
    ];

    const basic = salary.find((c) => c.code === 'BASIC')?.amount ?? 0;
    if (runType === 'fnf') {
      const days = balances.filter((b) => b.employee_id === employee.id && encashableTypes.has(b.leave_type_id as string)).reduce((s, b) => s + Math.max(0, Number(b.closing_balance)), 0);
      const encash = leaveEncashment(basic, days);
      const grat = gratuity(basic, employee.joinedOn, employee.exitedOn!);
      if (encash > 0) components.push({ code: 'LEAVE_ENCASHMENT', name: 'Leave encashment', type: 'earning', amount: encash, isTaxable: true });
      if (grat > 0) components.push({ code: 'GRATUITY', name: 'Gratuity', type: 'earning', amount: grat, isTaxable: false });
    }

    const myClaims = runType === 'off_cycle' ? [] : claims.filter((c) => c.employee_id === employee.id && free(c));
    const myLoans = runType === 'off_cycle' ? [] : (
      runType === 'fnf'
        ? must<Row[]>(await supabase.from('loan_repayments').select('id, amount, payroll_item_id, loans!inner(employee_id, status)').eq('status', 'pending').eq('loans.employee_id', employee.id).eq('loans.status', 'approved'))
        : loans.filter((l) => (l.loans as Row).employee_id === employee.id)
    ).filter(free);

    const declaration = declarations.find((d) => d.employee_id === employee.id);
    const regime = (declaration?.regime as string) === 'old' ? OLD_REGIME : NEW_REGIME;
    const verified = ((declaration?.tax_declaration_items as Row[]) ?? []).filter((i) => i.status === 'verified');
    const capped80c = Math.min(150000, verified.filter((i) => /80c$/i.test(String(i.section))).reduce((s, i) => s + Number(i.declared_amount), 0));
    const exemptions = regime.regime === 'old' ? capped80c + verified.filter((i) => !/80c$/i.test(String(i.section))).reduce((s, i) => s + Number(i.declared_amount), 0) : 0;

    const prior = priorRuns.filter((p) => p.employee_id === employee.id);
    let paidTaxableToDate = prior.reduce((s, p) => s + Number((p.salary_structure_snapshot as Row).taxableGross ?? 0), 0);
    let tdsToDate = prior.flatMap((p) => p.payroll_deductions as Row[]).filter((d) => d.component_code === 'tds').reduce((s, d) => s + Number(d.amount), 0);
    const futureSalary = structured.components;
    const futureMonthly = employee.exitedOn ? 0 : futureSalary.filter((c) => c.type === 'earning' && c.isTaxable).reduce((s, c) => s + c.amount, 0);

    const opening = openings.find((o) => o.employee_id === employee.id);
    let assumedMonths = 0;
    if (opening) {
      paidTaxableToDate += Number(opening.taxable_paid);
      tdsToDate += Number(opening.tds_paid);
    } else {
      const fyStart = financialYearStart(end);
      const from = employee.joinedOn > fyStart ? employee.joinedOn : fyStart;
      const elapsed = (Number(start.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(start.slice(5, 7)) - Number(from.slice(5, 7));
      const paidHere = new Set(prior.filter((p) => (p.payroll_runs as Row).run_type === 'regular' && String((p.payroll_runs as Row).period_start) < start).map((p) => (p.payroll_runs as Row).period_start)).size;
      assumedMonths = Math.max(0, elapsed - paidHere);
      if (assumedMonths > 0) warnings.push(`${employee.name}: TDS assumes ${assumedMonths} earlier month(s) were paid with tax deducted. Enter opening balances on Month End for exact figures.`);
    }

    const ruleSets: RuleConfig[] = [
      { ruleKey: 'epf', enabled: runType !== 'off_cycle', config: configured.get('epf') ?? { ...epfDefaultFor(start, end) } },
      { ruleKey: 'esi', enabled: runType !== 'off_cycle', config: configured.get('esi') ?? ESI_DEFAULT },
      { ruleKey: 'professional_tax', enabled: runType !== 'off_cycle' && Boolean(ptConfig), config: (ptConfig ?? {}) as Record<string, unknown> },
      { ruleKey: 'lwf', enabled: runType === 'regular' && lwfApplies(lwf, employee, end), config: lwf as unknown as Record<string, unknown> },
      { ruleKey: 'tds', enabled: true, config: (configured.get(regime.regime === 'old' ? 'tds_old' : 'tds') ?? regime) as unknown as Record<string, unknown> },
    ];

    const calcInput: PayrollCalculationInput = {
      employeeId: employee.id,
      salaryComponents: components,
      // already pro-rated above, so the engine gets no LOP to apply again
      attendance: { workingDays: summary.calendarDays, presentDays: summary.payableDays, paidLeaveDays: summary.paidLeave, lopDays: 0 },
      ruleSets,
      otherDeductions: myLoans.map((l) => ({ code: 'LOAN_EMI', label: 'Loan EMI', amount: Number(l.amount) })),
      declaredExemptions: exemptions,
      month,
      tax: { paidTaxableToDate, tdsToDate, monthsRemaining: monthsRemainingInFy(end), futureMonthly, assumedMonths },
    };
    const result = calculatePayrollItem(calcInput);

    const reimbursed = myClaims.reduce((s, c) => s + Number(c.total_amount), 0);
    const componentDeductions = components.filter((c) => c.type === 'deduction').map((c) => ({ code: c.code, amount: c.amount }));
    const emi = myLoans.reduce((s, l) => s + Number(l.amount), 0);
    const deductions = [
      ...result.statutory.filter((r) => r.employeeAmount > 0).map((r) => ({ code: r.ruleKey, amount: r.employeeAmount })),
      ...componentDeductions,
      ...(emi > 0 ? [{ code: 'LOAN_EMI', amount: emi }] : []),
    ];
    const premium = premiums.get(employee.id) ?? 0;
    if (premium > 0) deductions.push({ code: 'INSURANCE', amount: premium });
    const totalDeductions = deductions.reduce((s, d) => s + d.amount, 0);
    const gross = result.grossEarnings + reimbursed;
    const net = gross - totalDeductions;
    if (net < 0) warnings.push(`${employee.name}: deductions are higher than earnings. Review before approving.`);
    if (summary.unmarked > 0 && runType === 'regular') warnings.push(`${employee.name}: ${summary.unmarked} working day(s) have no attendance and are being paid.`);

    items.push({
      employee_id: employee.id,
      snapshot: {
        structureId: assignment.salaryStructureId,
        annualCtc: assignment.annualCtc,
        components: salary,
        taxableGross: components.filter((c) => c.type === 'earning' && c.isTaxable).reduce((s, c) => s + c.amount, 0),
        regime: regime.regime,
        summary,
      },
      gross,
      total_deductions: totalDeductions,
      net,
      lop_days: runType === 'off_cycle' ? 0 : summary.lopDays,
      earnings: [...result.earnings.map((e) => ({ code: e.code, amount: e.amount })), ...(reimbursed > 0 ? [{ code: 'REIMBURSEMENT', amount: reimbursed }] : [])],
      deductions,
      contributions: result.statutory.filter((r) => r.employerAmount > 0).map((r) => ({ code: r.ruleKey, amount: r.employerAmount })),
      trace: result.trace,
      loan_repayment_ids: myLoans.map((l) => l.id),
      reimbursement_ids: myClaims.map((c) => c.id),
      input_ids: oneOffs.map((i) => i.id),
    });
  }

  const { error } = await supabase.rpc('save_payroll_run', { p_run: runId, p_items: items });
  if (error) throw error;
  return { processed: items.length, skipped, warnings };
}

/** RLS hides a refused update as "0 rows changed", so ask for the row back. */
async function updateRun(runId: string, patch: Record<string, unknown>): Promise<void> {
  const { data, error } = await supabase.from('payroll_runs').update(patch).eq('id', runId).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('You do not have permission to change this payroll run.');
}

const NEXT_STATUS: Record<string, string> = {
  calculated: 'under_review',
  under_review: 'approved',
  approved: 'locked',
  locked: 'paid',
};

export async function advancePayrollRun(runId: string, currentStatus: string, approvedBy?: string): Promise<void> {
  const next = NEXT_STATUS[currentStatus];
  if (!next) throw new Error(`Cannot advance a run from "${currentStatus}".`);
  const patch: Record<string, unknown> = { status: next };
  if (next === 'approved') patch.approved_at = new Date().toISOString();
  if (next === 'approved' && approvedBy) patch.approved_by = approvedBy;
  if (next === 'locked') patch.locked_at = new Date().toISOString();
  if (next === 'paid') patch.paid_at = new Date().toISOString();
  await updateRun(runId, patch);
}

export async function sendBackToDraft(runId: string): Promise<void> {
  await updateRun(runId, { status: 'draft' });
}
