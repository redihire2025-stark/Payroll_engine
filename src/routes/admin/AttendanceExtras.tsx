import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardHeader } from '@/shared/ui/Card';
import { Button } from '@/shared/ui/Button';
import { Input, Select } from '@/shared/ui/Input';
import { ErrorState } from '@/shared/ui/EmptyState';
import { listEmployeesLite } from '@/modules/employee/employeeService';
import { listShifts } from '@/modules/attendance/attendanceService';
import * as api from '@/modules/attendance/monthEndService';
import { parsePunchCsv } from '@/modules/attendance/punchCsv';
import { currentPosition } from '@/shared/lib/native';
import { istDate } from '@/shared/lib/ist';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const message = (e: unknown) => (e as Error).message;

export function RosterTab({ companyId }: { companyId: string }) {
  const client = useQueryClient();
  const employees = useQuery({ queryKey: ['employees-lite', companyId], queryFn: () => listEmployeesLite(companyId) });
  const shifts = useQuery({ queryKey: ['shifts', companyId], queryFn: () => listShifts(companyId) });
  const roster = useQuery({ queryKey: ['roster', companyId], queryFn: () => api.listRoster(companyId, istDate()) });
  const [form, setForm] = useState({ employee: '', date: istDate(), choice: 'off' });
  const refresh = () => client.invalidateQueries({ queryKey: ['roster', companyId] });
  const save = useMutation({
    mutationFn: () =>
      api.setRosterEntry({ company_id: companyId, employee_id: form.employee, work_date: form.date, is_off: form.choice === 'off', shift_id: form.choice === 'off' ? null : form.choice }),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: api.deleteRosterEntry, onSuccess: refresh });
  const name = (id: unknown) => employees.data?.find((e) => e.id === id)?.name ?? '';
  const shiftName = (id: unknown) => shifts.data?.find((s) => s.id === id)?.name ?? 'Shift';

  return (
    <Card>
      <CardHeader title="Roster" subtitle="Override one person's day: a weekly off, or a different shift" />
      <form className="flex flex-wrap gap-3 px-5 pb-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Select required value={form.employee} onChange={(e) => setForm({ ...form, employee: e.target.value })}>
          <option value="">Employee…</option>
          {(employees.data ?? []).map((e) => <option key={e.id} value={e.id}>{e.name} ({e.code})</option>)}
        </Select>
        <Input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        <Select value={form.choice} onChange={(e) => setForm({ ...form, choice: e.target.value })}>
          <option value="off">Day off</option>
          {(shifts.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <Button type="submit" variant="primary" disabled={save.isPending}>Save</Button>
      </form>
      {save.error && <ErrorState message={message(save.error)} />}
      {(roster.data ?? []).map((r) => (
        <div key={r.id as string} className="flex items-center justify-between gap-3 border-t border-border-soft px-5 py-3 text-[13px]">
          <span>{name(r.employee_id)}</span>
          <span className="text-text-muted">{r.work_date as string} · {r.is_off ? 'Off' : shiftName(r.shift_id)}</span>
          <Button size="sm" variant="secondary" onClick={() => remove.mutate(r.id as string)}>Remove</Button>
        </div>
      ))}
    </Card>
  );
}

export function ImportTab({ companyId }: { companyId: string }) {
  const [text, setText] = useState('');
  const parsed = parsePunchCsv(text);
  const upload = useMutation({ mutationFn: () => api.importPunches(companyId, parsed.rows) });

  return (
    <Card>
      <CardHeader title="Import punches" subtitle="From a biometric device export: employee_code,date,in,out (for example EMP005,2026-12-01,09:30,18:30)" />
      <div className="flex flex-col gap-3 px-5 pb-5">
        <input type="file" accept=".csv,text/csv" onChange={async (e) => setText((await e.target.files?.[0]?.text()) ?? '')} />
        <textarea rows={6} className="rounded-lg border border-border p-3 font-mono text-[12px]" value={text} onChange={(e) => setText(e.target.value)} />
        {parsed.bad.length > 0 && <p className="text-[12px] text-danger">Unreadable lines: {parsed.bad.join(', ')}</p>}
        <Button variant="primary" disabled={!parsed.rows.length || upload.isPending} onClick={() => upload.mutate()}>
          Import {parsed.rows.length} row(s)
        </Button>
        {upload.error && <ErrorState message={message(upload.error)} />}
        {upload.data && (
          <div className="text-[12.5px]">
            <p className="text-success">Imported {upload.data.imported}.</p>
            {upload.data.errors.map((e, i) => <p key={i} className="text-danger">{e.row.code} {e.row.date}: {e.error}</p>)}
          </div>
        )}
      </div>
    </Card>
  );
}

export function RulesTab({ companyId }: { companyId: string }) {
  const client = useQueryClient();
  const rules = useQuery({ queryKey: ['attendance-rules', companyId], queryFn: () => api.getAttendanceRules(companyId) });
  const refresh = () => client.invalidateQueries({ queryKey: ['attendance-rules', companyId] });
  const save = useMutation({
    mutationFn: (v: { offs: number[]; fence: boolean }) => api.saveAttendanceRules(companyId, v.offs, v.fence),
    onSuccess: refresh,
  });
  const locate = useMutation({
    mutationFn: async (b: { id: string; radius: number }) => {
      const p = await currentPosition();
      if (!p) throw new Error('Could not read your location. Allow location access and try again.');
      await api.saveBranchLocation(b.id, p.lat, p.lng, b.radius);
    },
    onSuccess: refresh,
  });
  if (!rules.data) return null;
  const { weeklyOffs, enforceGeofence, branches } = rules.data;

  return (
    <Card>
      <CardHeader title="Attendance rules" subtitle="Weekly offs and where people may punch from" />
      <div className="flex flex-col gap-4 px-5 pb-5 text-[13px]">
        <div className="flex flex-wrap gap-3">
          Weekly offs:
          {DAYS.map((d, i) => (
            <label key={d} className="flex items-center gap-1">
              <input type="checkbox" checked={weeklyOffs.includes(i)} onChange={() => save.mutate({ offs: weeklyOffs.includes(i) ? weeklyOffs.filter((x) => x !== i) : [...weeklyOffs, i], fence: enforceGeofence })} />
              {d}
            </label>
          ))}
        </div>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={enforceGeofence} onChange={(e) => save.mutate({ offs: weeklyOffs, fence: e.target.checked })} />
          Only allow punches within the office area
        </label>
        {branches.map((b) => (
          <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-border-soft pt-3">
            <span>{b.name}: {b.latitude == null ? 'no location set' : `${b.latitude.toFixed(5)}, ${b.longitude?.toFixed(5)} (${b.geofence_radius_m} m)`}</span>
            <Button size="sm" variant="secondary" onClick={() => locate.mutate({ id: b.id, radius: b.geofence_radius_m })}>Use my current location</Button>
          </div>
        ))}
        {(save.error || locate.error) && <ErrorState message={message(save.error || locate.error)} />}
      </div>
    </Card>
  );
}
