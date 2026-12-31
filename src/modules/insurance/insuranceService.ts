import { supabase } from '@/shared/lib/supabaseClient';

export const KIND_LABELS = { health: 'Group health', accident: 'Group accident', term: 'Group term life' } as const;
export type PolicyKind = keyof typeof KIND_LABELS;

export interface Policy { id: string; kind: PolicyKind; insurer: string; policyNumber: string; startDate: string; endDate: string | null; sumInsured: number }
export interface Member { id: string; policyId: string; employeeId: string; memberId: string | null; dependents: string | null; employeeMonthly: number; employerMonthly: number }

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const toPolicy = (r: Row): Policy => ({ id: r.id, kind: r.kind, insurer: r.insurer, policyNumber: r.policy_number, startDate: r.start_date, endDate: r.end_date, sumInsured: Number(r.sum_insured) });
const toMember = (r: Row): Member => ({ id: r.id, policyId: r.policy_id, employeeId: r.employee_id, memberId: r.member_id, dependents: r.dependents, employeeMonthly: Number(r.employee_monthly), employerMonthly: Number(r.employer_monthly) });

export async function listPolicies(companyId: string): Promise<Policy[]> {
  const { data, error } = await supabase.from('insurance_policies').select('*').eq('company_id', companyId).order('start_date', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(toPolicy);
}

export async function listMembers(companyId: string, employeeId?: string): Promise<Member[]> {
  let q = supabase.from('insurance_members').select('*').eq('company_id', companyId);
  if (employeeId) q = q.eq('employee_id', employeeId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map(toMember);
}

export async function addPolicy(companyId: string, p: Omit<Policy, 'id'>): Promise<void> {
  const { error } = await supabase.from('insurance_policies').insert({
    company_id: companyId, kind: p.kind, insurer: p.insurer, policy_number: p.policyNumber, start_date: p.startDate, end_date: p.endDate, sum_insured: p.sumInsured,
  });
  if (error) throw error;
}

export async function saveMember(companyId: string, m: Omit<Member, 'id'>): Promise<void> {
  const { error } = await supabase.from('insurance_members').upsert(
    { company_id: companyId, policy_id: m.policyId, employee_id: m.employeeId, member_id: m.memberId, dependents: m.dependents, employee_monthly: m.employeeMonthly, employer_monthly: m.employerMonthly },
    { onConflict: 'policy_id,employee_id' }
  );
  if (error) throw error;
}

export async function removeMember(id: string): Promise<void> {
  const { error } = await supabase.from('insurance_members').delete().eq('id', id);
  if (error) throw error;
}

/** Monthly employee share per employee, for policies in force during the pay period. */
export function premiumsFor(policies: Policy[], members: Member[], start: string, end: string): Map<string, number> {
  const active = new Set(policies.filter((p) => p.startDate <= end && (!p.endDate || p.endDate >= start)).map((p) => p.id));
  const out = new Map<string, number>();
  for (const m of members) {
    if (active.has(m.policyId) && m.employeeMonthly > 0) out.set(m.employeeId, (out.get(m.employeeId) ?? 0) + m.employeeMonthly);
  }
  return out;
}
