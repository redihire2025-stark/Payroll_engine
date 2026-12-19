import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/shared/ui/Button';
import { DownloadIcon } from '@/shared/ui/icons';
import { EmptyState, ErrorState } from '@/shared/ui/EmptyState';
import { PayslipDocument } from '@/modules/payslip/PayslipDocument';
import { getEmployee } from '@/modules/employee/employeeService';
import { getPayrollRun, getPayrollItemForEmployee } from '@/modules/payroll/payrollService';
import { downloadPayslipPdf } from '@/modules/payslip/payslipService';

export default function Payslip() {
  const { id, employeeId } = useParams();
  const [downloading, setDownloading] = useState(false);

  const employeeQuery = useQuery({ queryKey: ['employee', employeeId], queryFn: () => getEmployee(employeeId!), enabled: Boolean(employeeId) });
  const runQuery = useQuery({ queryKey: ['payroll-run', id], queryFn: () => getPayrollRun(id!), enabled: Boolean(id) });
  const itemQuery = useQuery({
    queryKey: ['payroll-item', id, employeeId],
    queryFn: () => getPayrollItemForEmployee(id!, employeeId!),
    enabled: Boolean(id && employeeId),
  });
  const [downloadError, setDownloadError] = useState<string | null>(null);

  async function handleDownload() {
    setDownloading(true);
    setDownloadError(null);
    try {
      await downloadPayslipPdf(id!, employeeId!);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Could not create that PDF.');
    } finally {
      setDownloading(false);
    }
  }

  const error = employeeQuery.error || runQuery.error || itemQuery.error;
  const loading = employeeQuery.isLoading || runQuery.isLoading || itemQuery.isLoading;

  if (error) return <ErrorState message={(error as Error).message} />;
  if (loading) return <div className="text-[13px] text-text-faint">Loading…</div>;

  const employee = employeeQuery.data;
  const run = runQuery.data;
  const item = itemQuery.data;

  if (!employee || !run || !item) {
    return <EmptyState title="Payslip not available" description="This payslip hasn't been generated yet, or this payroll run hasn't been calculated for this employee." />;
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <div className="text-[12.5px] text-text-faint">
          <Link to="/admin/payroll" className="text-accent">Payroll</Link> / {run.periodStart} – {run.periodEnd} / {employee.name}
        </div>
                  <Button variant="primary" size="sm" icon={<DownloadIcon width={15} height={15} />} disabled={downloading} onClick={handleDownload}>
            {downloading ? 'Preparing…' : 'Download PDF'}
          </Button>
      </div>

      {downloadError && <p className="text-[12.5px] text-danger">{downloadError}</p>}
      <div className="mx-auto w-full max-w-3xl shadow-card overflow-hidden rounded-xl">
        <PayslipDocument runId={run.id} employeeId={employee.id} />
      </div>
    </div>
  );
}
