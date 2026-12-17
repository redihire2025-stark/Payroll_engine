import { openUrl } from '@/shared/lib/native';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DownloadIcon, FileTextIcon } from '@/shared/ui/icons';
import { EmptyState, ErrorState, LoadingRows } from '@/shared/ui/EmptyState';
import { useSession } from '@/shared/lib/session';
import { listMyPayslips } from '@/modules/payroll/payrollService';
import { getSignedPayslipUrl } from '@/modules/payslip/payslipService';
import { PayslipDocument } from '@/modules/payslip/PayslipDocument';

function periodLabel(periodStart: string, periodEnd: string): string {
  const start = new Date(`${periodStart}T00:00:00`);
  const end = new Date(`${periodEnd}T00:00:00`);
  const daysInMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const isFullMonth = start.getDate() === 1 && end.getDate() === daysInMonth && start.getMonth() === end.getMonth();
  return isFullMonth ? start.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : `${periodStart} – ${periodEnd}`;
}

export default function EssPayslips() {
  const { user } = useSession();
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ['my-payslips', user?.employeeId],
    queryFn: () => listMyPayslips(user!.employeeId),
    enabled: Boolean(user?.employeeId),
  });
  const payslips = [...(listQuery.data ?? [])].sort((a, b) => (a.periodStart < b.periodStart ? 1 : -1));

  useEffect(() => {
    if (!selectedRunId && payslips.length > 0) setSelectedRunId(payslips[0].runId);
  }, [payslips, selectedRunId]);

  const selected = payslips.find((p) => p.runId === selectedRunId) ?? null;

  async function handleDownload() {
    if (!selected) return;
    setDownloadError(null);
    if (!selected.payslipId) return;
    setDownloading(true);
    try {
      const url = await getSignedPayslipUrl(selected.payslipId);
      void openUrl(url);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Could not open that payslip.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 px-5 pt-6 lg:px-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[19px] font-bold text-text">Payslips</div>
          {payslips.length > 0 && <p className="mt-0.5 text-[12.5px] text-text-faint">{payslips.length} payslip{payslips.length === 1 ? '' : 's'} on record</p>}
        </div>
        {payslips.length > 0 && (
          <div className="flex items-center gap-2.5">
            <select
              value={selectedRunId ?? ''}
              onChange={(e) => setSelectedRunId(e.target.value)}
              className="rounded-lg border border-border bg-white px-3 py-2 text-[12.5px] font-semibold text-text"
            >
              {payslips.map((p) => (
                <option key={p.runId} value={p.runId}>{periodLabel(p.periodStart, p.periodEnd)}</option>
              ))}
            </select>
            {selected?.payslipId ? (
              <button
                onClick={handleDownload}
                disabled={downloading}
                className="flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-[12.5px] font-semibold text-white transition-transform active:scale-95 disabled:opacity-50"
              >
                <DownloadIcon width={15} height={15} />
                {downloading ? 'Opening…' : 'Download'}
              </button>
            ) : (
              selected && (
                <Link
                  to={`/print/payslip/${selected.runId}/${user?.employeeId}`}
                  target="_blank"
                  className="flex items-center gap-1.5 rounded-lg border border-border px-3.5 py-2 text-[12.5px] font-semibold text-text-muted"
                >
                  <DownloadIcon width={15} height={15} />
                  View
                </Link>
              )
            )}
          </div>
        )}
      </div>

      {listQuery.error && <ErrorState message={(listQuery.error as Error).message} />}
      {downloadError && <p className="text-[12.5px] text-danger">{downloadError}</p>}

      {listQuery.isLoading ? (
        <LoadingRows />
      ) : payslips.length === 0 ? (
        <EmptyState icon={<FileTextIcon width={20} height={20} />} title="No payslips yet" description="Once payroll has been processed for you, payslips will appear here." />
      ) : (
        selected && (
          <div className="w-full max-w-3xl overflow-hidden rounded-xl border border-border bg-white">
            <PayslipDocument runId={selected.runId} employeeId={user!.employeeId} />
          </div>
        )
      )}
    </div>
  );
}
