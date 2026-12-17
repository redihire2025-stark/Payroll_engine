import { supabase } from '@/shared/lib/supabaseClient';
import { listEmployeesLite } from '@/modules/employee/employeeService';
import { IST_OFFSET, istDate, istTime } from '@/shared/lib/ist';
import { currentPosition } from '@/shared/lib/native';

export interface CorrectionRow {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string;
  requestedIn: string | null;
  requestedOut: string | null;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
}

/**
 * attendance_corrections has no company_id column (see supabase/migrations/0002) —
 * it's scoped by employee_id only, so we resolve the company's employee ids
 * first and filter by those, rather than a cross-table PostgREST embed.
 */
export async function listCorrections(companyId: string): Promise<CorrectionRow[]> {
  const employees = await listEmployeesLite(companyId);
  if (employees.length === 0) return [];
  const nameById = new Map(employees.map((e) => [e.id, e.name]));

  const { data, error } = await supabase
    .from('attendance_corrections')
    .select('id, employee_id, requested_check_in, requested_check_out, reason, status, created_at')
    .in('employee_id', employees.map((e) => e.id))
    .order('created_at', { ascending: false });
  if (error) throw error;

  return (data ?? []).map((r) => ({
    id: r.id as string,
    employeeId: r.employee_id as string,
    employeeName: nameById.get(r.employee_id as string) ?? 'Unknown',
    date: r.requested_check_in ? istDate(new Date(r.requested_check_in as string)) : '',
    requestedIn: istTime(r.requested_check_in as string | null),
    requestedOut: istTime(r.requested_check_out as string | null),
    reason: r.reason as string,
    status: r.status as CorrectionRow['status'],
  }));
}

export async function decideCorrection(correctionId: string, decision: 'approved' | 'rejected'): Promise<void> {
  const { error } = await supabase.rpc('decide_correction', { p_id: correctionId, p_decision: decision });
  if (error) throw error;
}

export interface TodayAttendance {
  id: string | null;
  checkIn: string | null;
  checkOut: string | null;
}

export async function getTodayAttendance(employeeId: string): Promise<TodayAttendance> {
  // An open punch from a night shift still counts as "today".
  const since = istDate(new Date(Date.now() - 20 * 3600_000));
  const { data, error } = await supabase
    .from('attendance_records')
    .select('id, work_date, check_in_at, check_out_at')
    .eq('employee_id', employeeId)
    .gte('work_date', since)
    .order('work_date', { ascending: false });
  if (error) throw error;
  const row = (data ?? []).find((r) => r.work_date === istDate() || (r.check_in_at && !r.check_out_at));
  return { id: (row?.id as string) ?? null, checkIn: (row?.check_in_at as string) ?? null, checkOut: (row?.check_out_at as string) ?? null };
}

/** The database decides the time, the shift and whether you are inside the office area. */
export async function punch(action: 'in' | 'out'): Promise<void> {
  const position = await currentPosition();
  const { error } = await supabase.rpc('punch', { p_action: action, p_lat: position?.lat ?? null, p_lng: position?.lng ?? null });
  if (error) throw new Error(error.message);
}

export interface CreateCorrectionInput {
  employeeId: string;
  date: string;
  checkInTime: string;
  checkOutTime: string;
  reason: string;
}

export async function createCorrection(input: CreateCorrectionInput): Promise<void> {
  const { error } = await supabase.from('attendance_corrections').insert({
    employee_id: input.employeeId,
    requested_check_in: `${input.date}T${input.checkInTime}:00${IST_OFFSET}`,
    requested_check_out: `${input.date}T${input.checkOutTime}:00${IST_OFFSET}`,
    reason: input.reason,
  });
  if (error) throw error;
}

export interface MyCorrectionRow {
  id: string;
  date: string;
  requestedIn: string | null;
  requestedOut: string | null;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
}

export async function listMyCorrections(employeeId: string): Promise<MyCorrectionRow[]> {
  const { data, error } = await supabase
    .from('attendance_corrections')
    .select('id, requested_check_in, requested_check_out, reason, status, created_at')
    .eq('employee_id', employeeId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id as string,
    date: r.requested_check_in ? istDate(new Date(r.requested_check_in as string)) : '',
    requestedIn: istTime(r.requested_check_in as string | null),
    requestedOut: istTime(r.requested_check_out as string | null),
    reason: r.reason as string,
    status: r.status as MyCorrectionRow['status'],
  }));
}

export interface AttendanceDay {
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  status: string;
}

export async function listMyAttendance(employeeId: string, monthStart: string, monthEnd: string): Promise<AttendanceDay[]> {
  const { data, error } = await supabase
    .from('attendance_records')
    .select('work_date, check_in_at, check_out_at, status')
    .eq('employee_id', employeeId)
    .gte('work_date', monthStart)
    .lte('work_date', monthEnd)
    .order('work_date', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    date: r.work_date as string,
    checkIn: istTime(r.check_in_at as string | null),
    checkOut: istTime(r.check_out_at as string | null),
    status: r.status as string,
  }));
}

export interface ShiftRow {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  graceMinutes: number;
}

export async function listShifts(companyId: string): Promise<ShiftRow[]> {
  const { data, error } = await supabase
    .from('shifts')
    .select('id, name, start_time, end_time, grace_minutes')
    .eq('company_id', companyId)
    .order('name');
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id as string,
    name: r.name as string,
    startTime: (r.start_time as string).slice(0, 5),
    endTime: (r.end_time as string).slice(0, 5),
    graceMinutes: r.grace_minutes as number,
  }));
}

export async function createShift(companyId: string, name: string, startTime: string, endTime: string, graceMinutes: number): Promise<void> {
  const { error } = await supabase.from('shifts').insert({ company_id: companyId, name, start_time: startTime, end_time: endTime, grace_minutes: graceMinutes });
  if (error) throw error;
}

export interface ShiftAssignmentRow {
  id: string;
  employeeId: string;
  employeeName: string;
  shiftId: string;
  shiftName: string;
  effectiveFrom: string;
  effectiveTo: string | null;
}

export async function listShiftAssignments(companyId: string): Promise<ShiftAssignmentRow[]> {
  const employees = await listEmployeesLite(companyId);
  if (employees.length === 0) return [];
  const nameById = new Map(employees.map((e) => [e.id, e.name]));

  const { data, error } = await supabase
    .from('shift_assignments')
    .select('id, employee_id, effective_from, effective_to, shifts(id, name)')
    .in('employee_id', employees.map((e) => e.id))
    .order('effective_from', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => {
    const shift = r.shifts as unknown as { id: string; name: string } | null;
    return {
      id: r.id as string,
      employeeId: r.employee_id as string,
      employeeName: nameById.get(r.employee_id as string) ?? 'Unknown',
      shiftId: shift?.id ?? '',
      shiftName: shift?.name ?? 'Unknown',
      effectiveFrom: r.effective_from as string,
      effectiveTo: r.effective_to as string | null,
    };
  });
}

/** Closes out any open assignment for the employee before starting the new one — mirrors assignSalaryStructure's pattern. */
export async function assignShift(employeeId: string, shiftId: string, effectiveFrom: string): Promise<void> {
  const { error: closeErr } = await supabase
    .from('shift_assignments')
    .update({ effective_to: effectiveFrom })
    .eq('employee_id', employeeId)
    .is('effective_to', null);
  if (closeErr) throw closeErr;

  const { error } = await supabase.from('shift_assignments').insert({ employee_id: employeeId, shift_id: shiftId, effective_from: effectiveFrom });
  if (error) throw error;
}
