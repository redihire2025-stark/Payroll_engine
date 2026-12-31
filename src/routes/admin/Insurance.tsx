import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardHeader } from '@/shared/ui/Card';
import { Button } from '@/shared/ui/Button';
import { Field, Input, Select } from '@/shared/ui/Input';
import { EmptyState, ErrorState, LoadingRows } from '@/shared/ui/EmptyState';
import { useSession } from '@/shared/lib/session';
import { formatINR } from '@/shared/lib/format';
import { canPreparePayroll } from '@/shared/lib/permissions';
import { listEmployeesLite } from '@/modules/employee/employeeService';
import { addPolicy, KIND_LABELS, listMembers, listPolicies, removeMember, saveMember, type Policy, type PolicyKind } from '@/modules/insurance/insuranceService';

const EMPTY_POLICY = { kind: 'health' as PolicyKind, insurer: '', policyNumber: '', startDate: '', endDate: '', sumInsured: '' };
const EMPTY_MEMBER = { employeeId: '', memberId: '', dependents: '', employeeMonthly: '', employerMonthly: '' };

export default function Insurance() {
  const { user } = useSession();
  const companyId = user!.companyId;
  const canEdit = canPreparePayroll(user!.roles);
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['insurance', companyId],
    queryFn: async () => {
      const [policies, members, employees] = await Promise.all([listPolicies(companyId), listMembers(companyId), listEmployeesLite(companyId)]);
      return { policies, members, employees };
    },
  });
  const refresh = () => client.invalidateQueries({ queryKey: ['insurance', companyId] });
  const [form, setForm] = useState(EMPTY_POLICY);
  const create = useMutation({
    mutationFn: () => addPolicy(companyId, { ...form, endDate: form.endDate || null, sumInsured: Number(form.sumInsured || 0) }),
    onSuccess: () => { setForm(EMPTY_POLICY); refresh(); },
  });
  const set = (k: keyof typeof EMPTY_POLICY) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  if (query.error) return <ErrorState message={(query.error as Error).message} />;
  if (!query.data) return <LoadingRows />;
  const { policies, members, employees } = query.data;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-[22px] font-bold text-text">Insurance</h1>
        <p className="mt-1 text-[13px] text-text-faint">
          Record the policies your company has bought and who is covered. The employee's share is deducted in each monthly payroll while the policy is in force.
          Policies are not bought or claimed through this app. ESI is filed under PF &amp; ESI Filing.
        </p>
      </div>

      {canEdit && (
        <Card>
          <CardHeader title="Add a policy" />
          <form className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-3" onSubmit={(e: FormEvent) => { e.preventDefault(); create.mutate(); }}>
            <Field label="Type">
              <Select value={form.kind} onChange={set('kind')}>
                {Object.entries(KIND_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="Insurer"><Input required value={form.insurer} onChange={set('insurer')} /></Field>
            <Field label="Policy number"><Input required value={form.policyNumber} onChange={set('policyNumber')} /></Field>
            <Field label="Start date"><Input required type="date" value={form.startDate} onChange={set('startDate')} /></Field>
            <Field label="End date"><Input type="date" min={form.startDate} value={form.endDate} onChange={set('endDate')} /></Field>
            <Field label="Sum insured per person (₹)"><Input type="number" min="0" value={form.sumInsured} onChange={set('sumInsured')} /></Field>
            <div className="sm:col-span-3">
              <Button type="submit" size="sm" variant="primary" disabled={create.isPending}>{create.isPending ? 'Saving…' : 'Add policy'}</Button>
              {create.error && <span className="ml-3 text-[12.5px] text-danger">{(create.error as Error).message}</span>}
            </div>
          </form>
        </Card>
      )}

      {!policies.length && <EmptyState title="No policies yet" description="Added policies and their covered employees appear here." />}
      {policies.map((p) => (
        <PolicyCard key={p.id} policy={p} canEdit={canEdit} companyId={companyId} employees={employees}
          members={members.filter((m) => m.policyId === p.id)} onChange={refresh} />
      ))}
    </div>
  );
}

function PolicyCard({ policy, members, employees, companyId, canEdit, onChange }: {
  policy: Policy;
  members: Awaited<ReturnType<typeof listMembers>>;
  employees: { id: string; name: string }[];
  companyId: string;
  canEdit: boolean;
  onChange: () => void;
}) {
  const [form, setForm] = useState(EMPTY_MEMBER);
  const set = (k: keyof typeof EMPTY_MEMBER) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const save = useMutation({
    mutationFn: () => saveMember(companyId, {
      policyId: policy.id, employeeId: form.employeeId, memberId: form.memberId || null, dependents: form.dependents || null,
      employeeMonthly: Number(form.employeeMonthly || 0), employerMonthly: Number(form.employerMonthly || 0),
    }),
    onSuccess: () => { setForm(EMPTY_MEMBER); onChange(); },
  });
  const remove = useMutation({ mutationFn: removeMember, onSuccess: onChange });
  const nameOf = (id: string) => employees.find((e) => e.id === id)?.name ?? '—';
  const error = save.error || remove.error;

  return (
    <Card>
      <CardHeader title={`${KIND_LABELS[policy.kind]} · ${policy.insurer}`}
        subtitle={`Policy ${policy.policyNumber} · cover ${formatINR(policy.sumInsured)} · ${policy.startDate} to ${policy.endDate ?? 'ongoing'} · ${members.length} covered`} />
      {members.map((m) => (
        <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border-soft px-5 py-2.5 text-[12.5px]">
          <span className="font-semibold text-text">{nameOf(m.employeeId)}{m.memberId && <span className="font-normal text-text-faint"> · ID {m.memberId}</span>}</span>
          <span className="text-text-muted">Employee {formatINR(m.employeeMonthly)} · Company {formatINR(m.employerMonthly)} a month</span>
          {canEdit && <button className="text-[12px] font-semibold text-danger" disabled={remove.isPending} onClick={() => remove.mutate(m.id)}>Remove</button>}
        </div>
      ))}
      {canEdit && (
        <form className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <Field label="Employee">
            <Select required value={form.employeeId} onChange={set('employeeId')}>
              <option value="">Choose…</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </Select>
          </Field>
          <Field label="Member ID"><Input value={form.memberId} onChange={set('memberId')} /></Field>
          <Field label="Family covered"><Input value={form.dependents} onChange={set('dependents')} placeholder="Spouse, 1 child" /></Field>
          <Field label="Employee pays / month"><Input type="number" min="0" step="0.01" value={form.employeeMonthly} onChange={set('employeeMonthly')} /></Field>
          <Field label="Company pays / month"><Input type="number" min="0" step="0.01" value={form.employerMonthly} onChange={set('employerMonthly')} /></Field>
          <div className="sm:col-span-5">
            <Button type="submit" size="sm" variant="secondary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save cover'}</Button>
            <span className="ml-3 text-[12px] text-text-faint">Saving an employee who is already covered updates their details.</span>
          </div>
        </form>
      )}
      {error && <p className="px-5 pb-4 text-[12.5px] text-danger">{(error as Error).message}</p>}
    </Card>
  );
}
