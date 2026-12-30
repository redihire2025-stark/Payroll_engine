// Loads attendance, leave, holidays and roster once per company and period.
import { supabase } from '@/shared/lib/supabaseClient';
import type { PeriodInput } from './period';

export interface PeriodEmployee {
  id: string;
  code: string;
  name: string;
  joinedOn: string;
  exitedOn: string | null;
  employmentType: string;
}

type Row = Record<string, unknown>;

async function all(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[]> {
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as Row[];
}

/** PostgREST returns at most 1000 rows per request, so page through. */
async function paged(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const rows = await all(build(from, from + 999));
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

export async function loadPeriodData(companyId: string, start: string, end: string) {
  const [emps, settings, holidays, roster, attendance, leaves] = await Promise.all([
    all(supabase.from('employees').select('id, employee_code, date_of_joining, date_of_exit, employment_type, employee_profiles(first_name, last_name)').eq('company_id', companyId).order('employee_code')),
    all(supabase.from('company_settings').select('weekly_offs').eq('company_id', companyId)),
    all(supabase.from('holidays').select('date, is_optional').eq('company_id', companyId).gte('date', start).lte('date', end)),
    paged((a, b) => supabase.from('roster_entries').select('employee_id, work_date, is_off').eq('company_id', companyId).gte('work_date', start).lte('work_date', end).order('id').range(a, b)),
    paged((a, b) => supabase.from('attendance_records').select('employee_id, work_date, status').eq('company_id', companyId).gte('work_date', start).lte('work_date', end).order('id').range(a, b)),
    paged((a, b) => supabase.from('leave_requests').select('employee_id, start_date, end_date, leave_types(is_paid)').eq('company_id', companyId).eq('status', 'approved').lte('start_date', end).gte('end_date', start).order('id').range(a, b)),
  ]);

  const employees: PeriodEmployee[] = emps.map((e) => {
    const p = e.employee_profiles as { first_name: string; last_name: string | null } | null;
    return {
      id: e.id as string,
      code: e.employee_code as string,
      name: [p?.first_name, p?.last_name].filter(Boolean).join(' ') || (e.employee_code as string),
      joinedOn: e.date_of_joining as string,
      exitedOn: (e.date_of_exit as string | null) ?? null,
      employmentType: (e.employment_type as string | null) ?? 'full_time',
    };
  });
  const holidaySet = new Set(holidays.filter((h) => !h.is_optional).map((h) => h.date as string));
  const weeklyOffs = (settings[0]?.weekly_offs as number[] | undefined) ?? [0, 6];

  return {
    employees,
    inputFor(e: PeriodEmployee): PeriodInput {
      return {
        start,
        end,
        joinedOn: e.joinedOn,
        exitedOn: e.exitedOn,
        weeklyOffs,
        holidays: holidaySet,
        roster: new Map(roster.filter((r) => r.employee_id === e.id).map((r) => [r.work_date as string, r.is_off as boolean])),
        attendance: new Map(attendance.filter((r) => r.employee_id === e.id).map((r) => [r.work_date as string, r.status as string])),
        leaves: leaves
          .filter((l) => l.employee_id === e.id)
          .map((l) => ({ start: l.start_date as string, end: l.end_date as string, paid: (l.leave_types as { is_paid: boolean } | null)?.is_paid ?? true })),
      };
    },
  };
}
