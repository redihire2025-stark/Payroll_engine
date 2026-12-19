import { supabase } from '@/shared/lib/supabaseClient';
import { callNetlifyFunction } from '@/shared/lib/netlifyFunctions';
import { buildPayslipPdf } from './generatePayslipPdf';
import { loadPayslipModel } from './payslipData';
import { sendPayslipReadyEmail } from '@/modules/notifications/notificationService';
import { runAsJob } from '@/modules/jobs/jobService';
import { saveFile } from '@/shared/lib/native';

export interface GeneratePayslipsResult {
  generated: number;
  alreadyExisted: number;
}

/** Idempotent — skips any payroll_item that already has a payslips row rather than overwriting it. Tracked as a background_jobs row. */
export async function generatePayslipsForRun(runId: string, companyId: string): Promise<GeneratePayslipsResult> {
  return runAsJob(companyId, 'payslip_generation', { runId }, () => generatePayslipsForRunInner(runId, companyId));
}

async function generatePayslipsForRunInner(runId: string, companyId: string): Promise<GeneratePayslipsResult> {
  const { data: run, error: runErr } = await supabase.from('payroll_runs').select('status').eq('id', runId).single();
  if (runErr) throw runErr;
  if (!['locked', 'paid'].includes(run.status)) {
    throw new Error('Payroll must be locked before payslips can be generated.');
  }

  const { data: items, error: itemsErr } = await supabase.from('payroll_items').select('id, employee_id').eq('payroll_run_id', runId);
  if (itemsErr) throw itemsErr;

  const { jsPDF } = await import('jspdf');

  let generated = 0;
  let alreadyExisted = 0;

  for (const item of items ?? []) {
    const { data: existing, error: existingErr } = await supabase.from('payslips').select('id').eq('payroll_item_id', item.id).maybeSingle();
    if (existingErr) throw existingErr;
    if (existing) {
      alreadyExisted += 1;
      continue;
    }

    const model = await loadPayslipModel(runId, item.employee_id as string);
    if (!model) continue;
    const doc = await buildPayslipPdf(new jsPDF({ unit: 'pt', format: 'letter' }), model);

    const blob = doc.output('blob');
    const storagePath = `${companyId}/${runId}/${item.employee_id}.pdf`;
    const { error: uploadErr } = await supabase.storage.from('payslips').upload(storagePath, blob, { contentType: 'application/pdf', upsert: true });
    if (uploadErr) throw uploadErr;

    const { data: inserted, error: insertErr } = await supabase
      .from('payslips')
      .insert({ payroll_item_id: item.id, storage_path: storagePath })
      .select('id')
      .single();
    if (insertErr) throw insertErr;

    sendPayslipReadyEmail(inserted.id as string).catch(() => {});

    generated += 1;
  }

  return { generated, alreadyExisted };
}

export async function getPayslipIdForItem(payrollItemId: string): Promise<string | null> {
  const { data, error } = await supabase.from('payslips').select('id').eq('payroll_item_id', payrollItemId).maybeSingle();
  if (error) throw error;
  return (data?.id as string) ?? null;
}

/** Authorization is derived server-side from the caller's own session, never a client-supplied id (see get-payslip-url.ts). */
export async function getSignedPayslipUrl(payslipId: string): Promise<string> {
  const { url } = await callNetlifyFunction<{ url: string }>('get-payslip-url', { payslipId });
  return url;
}

/** Builds the payslip PDF on this device from the saved figures, so it works whether or not a stored copy exists. */
export async function downloadPayslipPdf(runId: string, employeeId: string): Promise<void> {
  const model = await loadPayslipModel(runId, employeeId);
  if (!model) throw new Error('This payslip is not available yet.');
  const { jsPDF } = await import('jspdf');
  const doc = await buildPayslipPdf(new jsPDF({ unit: 'pt', format: 'letter' }), model);
  const safe = (t: string) => t.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  await saveFile(doc.output('blob'), `Payslip-${safe(model.summary.find(([k]) => k === 'Employee Name')?.[1] ?? 'employee')}-${safe(model.month)}.pdf`);
}
