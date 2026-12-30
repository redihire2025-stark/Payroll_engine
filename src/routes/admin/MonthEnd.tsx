import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardHeader } from '@/shared/ui/Card';
import { Button } from '@/shared/ui/Button';
import { Input, Select } from '@/shared/ui/Input';
import { ErrorState, LoadingRows } from '@/shared/ui/EmptyState';
import { useSession } from '@/shared/lib/session';
import { loadPeriodData } from '@/modules/payroll/periodData';
import { summarisePeriod } from '@/modules/payroll/period';
import * as api from '@/modules/attendance/monthEndService';
import { LwfCard } from './LwfCard';
import { canReleasePayroll } from '@/shared/lib/permissions';
import { csv } from '@/modules/payroll/exports';
import { downloadText } from '@/shared/lib/download';
import { istDate } from '@/shared/lib/ist';
import { financialYearFor } from '@/modules/tax/financialYear';

const HEADERS = ['Working', 'Present', 'Late', 'Half', 'Absent', 'Paid leave', 'Unpaid leave', 'No record', 'LOP'];

export default function MonthEnd() {
  const { user } = useSession();
  const companyId = user!.companyId;
  const client = useQueryClient();
  const [month, setMonth] = useState(istDate().slice(0, 7));
  const start = `${month}-01`;
  const end = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);

  const summary = useQuery({
    queryKey: ['month-summary', companyId, month],
    queryFn: async () => {
      const data = await loadPeriodData(companyId, start, end);
      return data.employees
        .filter((e) => e.joinedOn <= end && (!e.exitedOn || e.exitedOn >= start))
        .map((e) => {
          const s = summarisePeriod(data.inputFor(e));
          return { ...e, cells: [s.workingDays, s.present, s.late, s.halfDays, s.absent, s.paidLeave, s.unpaidLeave, s.unmarked, s.lopDays] };
        });
    },
  });
  const locked = useQuery({ queryKey: ['month-lock', companyId, start], queryFn: () => api.isMonthLocked(companyId, start) });
  const inputs = useQuery({ queryKey: ['pay-inputs', companyId, start], queryFn: () => api.listPayInputs(companyId, start) });

  const lock = useMutation({
    mutationFn: () => api.setMonthLock(companyId, start, !locked.data),
    onSuccess: () => client.invalidateQueries({ queryKey: ['month-lock', companyId, start] }),
  });
  const [form, setForm] = useState({ employee: '', kind: 'earning', label: '', amount: '', taxable: true });
  const refreshInputs = () => client.invalidateQueries({ queryKey: ['pay-inputs', companyId, start] });
  const add = useMutation({
    mutationFn: () => api.addPayInput({ company_id: companyId, employee_id: form.employee, month: start, kind: form.kind, label: form.label.trim(), amount: Number(form.amount), taxable: form.taxable }),
    onSuccess: () => { setForm({ ...form, label: '', amount: '' }); refreshInputs(); },
  });
  const remove = useMutation({ mutationFn: api.deletePayInput, onSuccess: refreshInputs });
  const [opening, setOpening] = useState({ employee: '', taxable: '', tds: '' });
  const saveOpening = useMutation({
    mutationFn: () => api.saveOpeningBalance({ company_id: companyId, employee_id: opening.employee, financial_year: financialYearFor(start), taxable_paid: Number(opening.taxable), tds_paid: Number(opening.tds) }),
    onSuccess: () => setOpening({ employee: '', taxable: '', tds: '' }),
  });
  const error = saveOpening.error || summary.error || locked.error || inputs.error || lock.error || add.error || remove.error;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold text-text">Month End</h1>
          <p className="mt-0.5 text-[13px] text-text-faint">Check attendance, lock the month, then run payroll</p>
        </div>
        <div className="flex gap-2">
          <Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          <Button variant="secondary" onClick={() => downloadText(`attendance-${month}.csv`, csv([['Code', 'Name', ...HEADERS], ...(summary.data ?? []).map((r) => [r.code, r.name, ...r.cells])]))}>
            Export
          </Button>
          <Button variant="primary" disabled={locked.isLoading || lock.isPending} onClick={() => lock.mutate()}>
            {locked.data ? 'Unlock month' : 'Lock month'}
          </Button>
        </div>
      </div>
      {!locked.data && end >= istDate() && (
        <p className="text-[12.5px] text-text-muted">This month has not ended. Locking it now stops everyone from clocking in or out for it.</p>
      )}
      {error && <ErrorState message={(error as Error).message} />}
      <Card>
        <CardHeader title="Attendance summary" subtitle={locked.data ? 'Locked: no attendance or leave changes' : 'Open'} />
        {summary.isLoading ? (
          <LoadingRows />
        ) : (
          <div className="overflow-x-auto px-5 pb-4">
            <table className="w-full min-w-[720px] text-right text-[12.5px]">
              <thead>
                <tr className="text-text-faint">
                  <th className="py-2 text-left">Employee</th>
                  {HEADERS.map((h) => <th key={h}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {(summary.data ?? []).map((r) => (
                  <tr key={r.id} className="border-t border-border-soft">
                    <td className="py-2 text-left">{r.name}</td>
                    {r.cells.map((c, i) => <td key={HEADERS[i]}>{c}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card>
        <CardHeader title="Bonus, arrears and other deductions" subtitle="Added to this month's payroll" />
        <form className="flex flex-wrap items-center gap-3 px-5 pb-4" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
          <Select required value={form.employee} onChange={(e) => setForm({ ...form, employee: e.target.value })}>
            <option value="">Employee…</option>
            {(summary.data ?? []).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </Select>
          <Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            <option value="earning">Pay</option>
            <option value="deduction">Deduct</option>
          </Select>
          <Input placeholder="Label (e.g. Arrears)" required value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
          <Input type="number" min="1" placeholder="Amount" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          <label className="flex items-center gap-1 text-[12.5px]"><input type="checkbox" checked={form.taxable} onChange={(e) => setForm({ ...form, taxable: e.target.checked })} />Taxable</label>
          <Button type="submit" variant="secondary" disabled={add.isPending}>Add</Button>
        </form>
        {(inputs.data ?? []).map((i) => (
          <div key={i.id as string} className="flex justify-between gap-3 border-t border-border-soft px-5 py-2.5 text-[13px]">
            <span>{summary.data?.find((e) => e.id === i.employee_id)?.name} · {i.label as string}</span>
            <span>{i.kind === 'deduction' ? '−' : '+'}₹{Number(i.amount).toLocaleString('en-IN')}</span>
            <Button size="sm" variant="secondary" disabled={Boolean(i.payroll_item_id)} onClick={() => remove.mutate(i.id as string)}>Remove</Button>
          </div>
        ))}
      </Card>
      {canReleasePayroll(user!.roles) && <LwfCard companyId={companyId} employees={summary.data ?? []} />}
      <Card>
        <CardHeader title="Tax opening balances" subtitle={`Salary and TDS already paid in ${financialYearFor(start)} before you started using this system`} />
        <form className="flex flex-wrap items-center gap-3 px-5 pb-5" onSubmit={(e) => { e.preventDefault(); saveOpening.mutate(); }}>
          <Select required value={opening.employee} onChange={(e) => setOpening({ ...opening, employee: e.target.value })}>
            <option value="">Employee…</option>
            {(summary.data ?? []).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </Select>
          <Input type="number" min="0" required placeholder="Taxable salary paid" value={opening.taxable} onChange={(e) => setOpening({ ...opening, taxable: e.target.value })} />
          <Input type="number" min="0" required placeholder="TDS deducted" value={opening.tds} onChange={(e) => setOpening({ ...opening, tds: e.target.value })} />
          <Button type="submit" variant="secondary" disabled={saveOpening.isPending}>Save</Button>
          {saveOpening.isSuccess && <span className="text-[12px] text-success">Saved</span>}
        </form>
      </Card>
    </div>
  );
}
