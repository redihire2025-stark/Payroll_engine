import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { Modal } from '@/shared/ui/Modal';
import { Field, Input, Select } from '@/shared/ui/Input';
import { Button } from '@/shared/ui/Button';
import { useSession } from '@/shared/lib/session';
import { createPayrollRun, executePayrollRun } from '@/modules/payroll/runPayroll';

function monthBounds(monthValue: string): { start: string; end: string } {
  const [year, month] = monthValue.split('-').map(Number);
  // UTC on purpose: local midnight in India is the previous day in UTC.
  return { start: `${monthValue}-01`, end: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10) };
}

export function NewPayrollRunModal({ onClose }: { onClose: () => void }) {
  const { user } = useSession();
  const navigate = useNavigate();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [runType, setRunType] = useState<'regular' | 'off_cycle' | 'fnf'>('regular');
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ processed: number; notes: string[] } | null>(null);

  const [runId, setRunId] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const { start, end } = monthBounds(month);
      const runId = await createPayrollRun({
        companyId: user!.companyId,
        periodStart: start,
        periodEnd: end,
        runType,
        createdBy: user!.id,
      });
      const result = await executePayrollRun(runId, user!.companyId);
      return { runId, result };
    },
    onSuccess: ({ runId, result }) => {
      setSummary({ processed: result.processed, notes: [...result.warnings, ...result.skipped.map((x) => x.reason)] });
      setRunId(runId);
    },
    onError: (err) => setError(err instanceof Error ? err.message : 'Could not run payroll.'),
  });

  return (
    <Modal title="New Payroll Run" onClose={onClose}>
      {summary ? (
        <div className="flex flex-col items-center gap-2 py-4 text-center">
          <p className="text-[14px] font-semibold text-text">Calculated for {summary.processed} employee{summary.processed === 1 ? '' : 's'}</p>
          {summary.notes.length > 0 && (
            <ul className="max-h-48 w-full overflow-y-auto text-left text-[12px] text-warning">
              {summary.notes.map((n, i) => <li key={i}>• {n}</li>)}
            </ul>
          )}
          <Button variant="primary" onClick={() => navigate(`/admin/payroll/${runId}`)}>Open run</Button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            mutation.mutate();
          }}
        >
          <Field label="Pay period">
            <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} required />
          </Field>
          <Field label="Run type">
            <Select value={runType} onChange={(e) => setRunType(e.target.value as typeof runType)}>
              <option value="regular">Regular</option>
              <option value="off_cycle">Off-cycle</option>
              <option value="fnf">Full & Final</option>
            </Select>
          </Field>
          <p className="text-[11.5px] text-text-faint">
            This calculates gross pay, EPF/ESI/Professional Tax/TDS and net pay for every employee with a salary structure
            assigned, using company-configured rule sets where set (sensible defaults otherwise).
          </p>
          {error && <p className="text-[12.5px] text-danger">{error}</p>}
          <div className="mt-1 flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={onClose} disabled={mutation.isPending}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={mutation.isPending}>
              {mutation.isPending ? 'Calculating…' : 'Calculate Payroll'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
