import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardHeader } from '@/shared/ui/Card';
import { Button } from '@/shared/ui/Button';
import { Field, Input, Select } from '@/shared/ui/Input';
import { EmptyState, ErrorState, LoadingRows } from '@/shared/ui/EmptyState';
import { useSession } from '@/shared/lib/session';
import { formatINR } from '@/shared/lib/format';
import { callNetlifyFunction } from '@/shared/lib/netlifyFunctions';
import { downloadPayrollFile } from '@/shared/lib/download';
import { canReleasePayroll } from '@/shared/lib/permissions';
import { listPayrollRuns } from '@/modules/payroll/payrollService';
import { dueDate, getRunTotals, listFilings, saveFiling, type Filing } from '@/modules/compliance/complianceService';

const SCHEMES = {
  pf: {
    title: 'Provident Fund (PF)',
    file: 'Download PF ECR file',
    portal: 'https://unifiedportal-emp.epfindia.gov.in/epfo/',
    steps: ['Sign in to the EPFO employer portal and open ECR upload.', 'Upload the text file and check the return statement.', 'Approve it, create the challan and pay.', 'Record the challan number (TRRN) below.'],
  },
  esi: {
    title: 'Employees\u2019 State Insurance (ESI)',
    file: 'Download ESI upload file (.xls)',
    portal: 'https://portal.esic.gov.in/',
    steps: ['Sign in to the ESIC employer portal and open Monthly Contribution.', 'Choose the month, upload the .xls file and fix any errors it reports.', 'Submit, create the challan and pay.', 'Record the challan number below.'],
  },
} as const;

export default function Compliance() {
  const { user } = useSession();
  const companyId = user!.companyId;
  const canFile = canReleasePayroll(user!.roles);
  const query = useQuery({
    queryKey: ['compliance', companyId],
    queryFn: async () => {
      const [runs, filings] = await Promise.all([listPayrollRuns(companyId), listFilings(companyId)]);
      return { runs: runs.filter((r) => ['approved', 'locked', 'paid'].includes(r.status)), filings };
    },
  });
  const [selected, setSelected] = useState('');
  const run = query.data?.runs.find((r) => r.id === selected) ?? query.data?.runs[0];
  const totals = useQuery({ queryKey: ['run-totals', run?.id], queryFn: () => getRunTotals(run!.id), enabled: Boolean(run) });

  if (query.error) return <ErrorState message={(query.error as Error).message} />;
  if (!query.data) return <LoadingRows />;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-[22px] font-bold text-text">PF &amp; ESI Filing</h1>
        <p className="mt-1 text-[13px] text-text-faint">Download the file for each approved payroll, upload it on the government portal, then record the payment here.</p>
      </div>
      {!run ? (
        <EmptyState title="No approved payroll yet" description="Approve a payroll run, then its PF and ESI files appear here." />
      ) : (
        <>
          <Field label="Payroll run">
            <Select value={run.id} onChange={(e) => setSelected(e.target.value)}>
              {query.data.runs.map((r) => (
                <option key={r.id} value={r.id}>{r.periodStart} to {r.periodEnd}{r.runType === 'regular' ? '' : ` (${r.runType === 'fnf' ? 'Full & Final' : 'Off-cycle'})`}</option>
              ))}
            </Select>
          </Field>
          {!canFile && <p className="text-[12.5px] text-text-faint">The Company Owner, Company Admin or Payroll Admin downloads the files and records payments.</p>}
          {totals.error && <ErrorState message={(totals.error as Error).message} />}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            {(['pf', 'esi'] as const).map((kind) => (
              <SchemeCard key={`${kind}-${run.id}`} kind={kind} companyId={companyId} runId={run.id} periodStart={run.periodStart} canFile={canFile}
                total={totals.data?.[kind]} filing={query.data.filings.find((f) => f.kind === kind && f.month === `${run.periodStart.slice(0, 7)}-01`)} />
            ))}
          </div>
          <p className="text-[12px] text-text-faint">
            UAN and ESI numbers are entered on each employee's page under <Link to="/admin/employees" className="text-accent">Employees</Link>.
          </p>
        </>
      )}
    </div>
  );
}

function SchemeCard({ kind, companyId, runId, periodStart, canFile, total, filing }: {
  kind: 'pf' | 'esi';
  companyId: string;
  runId: string;
  periodStart: string;
  canFile: boolean;
  total: number | undefined;
  filing: Filing | undefined;
}) {
  const scheme = SCHEMES[kind];
  const client = useQueryClient();
  const [form, setForm] = useState({ reference: filing?.reference ?? '', amount: filing ? String(filing.amount) : '', paidOn: filing?.paidOn ?? '' });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const file = useMutation({
    mutationFn: async () => {
      const result = await callNetlifyFunction<{ filename: string; content: string; encoding?: 'text' | 'base64'; missing: string[] }>('payroll-files', { runId, kind });
      await downloadPayrollFile(result);
      return result.missing;
    },
  });
  const save = useMutation({
    mutationFn: () => saveFiling(companyId, { kind, month: `${periodStart.slice(0, 7)}-01`, reference: form.reference.trim(), amount: Number(form.amount), paidOn: form.paidOn }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['compliance', companyId] }),
  });
  const error = file.error || save.error;

  return (
    <Card>
      <CardHeader title={scheme.title} subtitle={`Due ${dueDate(periodStart)} · ${filing ? `Paid ${filing.paidOn}` : 'Payment not recorded'}`} />
      <div className="flex flex-col gap-3 p-5 text-[12.5px]">
        <div className="flex items-baseline justify-between">
          <span className="text-text-faint">Contributions in this run{kind === 'pf' ? ' (portal adds admin and EDLI charges)' : ''}</span>
          <span className="font-mono-num text-[18px] font-bold text-text">{total === undefined ? '…' : formatINR(total)}</span>
        </div>
        <ol className="list-decimal pl-4 text-text-muted">{scheme.steps.map((s) => <li key={s}>{s}</li>)}</ol>
        <a href={scheme.portal} target="_blank" rel="noreferrer" className="self-start font-semibold text-accent">Open the portal ↗</a>
        {canFile && (
          <>
            <Button size="sm" variant="primary" className="self-start" disabled={file.isPending} onClick={() => file.mutate()}>
              {file.isPending ? 'Preparing…' : scheme.file}
            </Button>
            {file.data?.map((m) => <span key={m} className="text-warning">Left out: {m}</span>)}
            <form className="grid grid-cols-1 gap-3 border-t border-border-soft pt-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
              <Field label="Challan number"><Input required value={form.reference} onChange={set('reference')} /></Field>
              <Field label="Amount paid (₹)"><Input required type="number" min="0" step="0.01" value={form.amount} onChange={set('amount')} /></Field>
              <Field label="Paid on"><Input required type="date" value={form.paidOn} onChange={set('paidOn')} /></Field>
              <Button type="submit" size="sm" variant="secondary" className="justify-self-start" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Record payment'}</Button>
            </form>
          </>
        )}
        {error && <span className="text-danger">{(error as Error).message}</span>}
      </div>
    </Card>
  );
}
