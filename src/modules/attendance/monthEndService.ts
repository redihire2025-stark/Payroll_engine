import { supabase } from '@/shared/lib/supabaseClient';

type Result = { data: unknown; error: { message: string } | null };
async function run(q: PromiseLike<Result>): Promise<Record<string, unknown>[]> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as Record<string, unknown>[];
}

export async function isMonthLocked(companyId: string, month: string): Promise<boolean> {
  return (await run(supabase.from('attendance_locks').select('month').eq('company_id', companyId).eq('month', month))).length > 0;
}

export async function setMonthLock(companyId: string, month: string, locked: boolean): Promise<void> {
  await run(
    locked
      ? supabase.from('attendance_locks').insert({ company_id: companyId, month })
      : supabase.from('attendance_locks').delete().eq('company_id', companyId).eq('month', month)
  );
}

export async function listPayInputs(companyId: string, month: string) {
  return run(supabase.from('payroll_inputs').select('id, employee_id, kind, label, amount, taxable, payroll_item_id').eq('company_id', companyId).eq('month', month).order('created_at'));
}

export async function addPayInput(row: { company_id: string; employee_id: string; month: string; kind: string; label: string; amount: number; taxable: boolean }) {
  await run(supabase.from('payroll_inputs').insert(row));
}

export async function deletePayInput(id: string) {
  await run(supabase.from('payroll_inputs').delete().eq('id', id));
}

export async function setRosterEntry(row: { company_id: string; employee_id: string; work_date: string; shift_id: string | null; is_off: boolean }) {
  await run(supabase.from('roster_entries').upsert(row, { onConflict: 'employee_id,work_date' }));
}

export async function listRoster(companyId: string, from: string) {
  return run(supabase.from('roster_entries').select('id, employee_id, work_date, shift_id, is_off').eq('company_id', companyId).gte('work_date', from).order('work_date').limit(200));
}

export async function deleteRosterEntry(id: string) {
  await run(supabase.from('roster_entries').delete().eq('id', id));
}

export async function importPunches(companyId: string, rows: { code: string; date: string; in: string; out: string }[]) {
  const { data, error } = await supabase.rpc('import_punches', { p_company: companyId, p_rows: rows });
  if (error) throw new Error(error.message);
  return data as { imported: number; errors: { row: { code: string; date: string }; error: string }[] };
}

export async function getAttendanceRules(companyId: string) {
  const [settings, branches] = await Promise.all([
    run(supabase.from('company_settings').select('weekly_offs, enforce_geofence').eq('company_id', companyId)),
    run(supabase.from('branches').select('id, name, latitude, longitude, geofence_radius_m').eq('company_id', companyId).order('name')),
  ]);
  return {
    weeklyOffs: (settings[0]?.weekly_offs as number[]) ?? [0, 6],
    enforceGeofence: Boolean(settings[0]?.enforce_geofence),
    branches: branches as { id: string; name: string; latitude: number | null; longitude: number | null; geofence_radius_m: number }[],
  };
}

export async function saveAttendanceRules(companyId: string, weeklyOffs: number[], enforceGeofence: boolean) {
  await run(supabase.from('company_settings').update({ weekly_offs: weeklyOffs, enforce_geofence: enforceGeofence }).eq('company_id', companyId).select());
}

export async function saveBranchLocation(id: string, latitude: number, longitude: number, radius: number) {
  await run(supabase.from('branches').update({ latitude, longitude, geofence_radius_m: radius }).eq('id', id).select());
}

export async function saveOpeningBalance(row: { company_id: string; employee_id: string; financial_year: string; taxable_paid: number; tds_paid: number }) {
  await run(supabase.from('payroll_opening_balances').upsert(row, { onConflict: 'employee_id,financial_year' }));
}
