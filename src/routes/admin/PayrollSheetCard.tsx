import { useQuery } from '@tanstack/react-query';
import { Card, CardHeader } from '@/shared/ui/Card';
import { Button } from '@/shared/ui/Button';
import { ErrorState, LoadingRows } from '@/shared/ui/EmptyState';
import { downloadText } from '@/shared/lib/download';
import { listPayrollSheetItems } from '@/modules/payroll/payrollService';
import { buildPayrollSheet } from '@/modules/payroll/sheet';
import { csv } from '@/modules/payroll/exports';

const show = (v: string | number) => (typeof v === 'number' ? v.toLocaleString('en-IN') : v);

export function PayrollSheetCard({ runId, periodStart }: { runId: string; periodStart: string }) {
  // Keyed under payroll-items so a recalculation refreshes the sheet too.
  const { data, isLoading, error } = useQuery({ queryKey: ['payroll-items', runId, 'sheet'], queryFn: () => listPayrollSheetItems(runId) });
  if (error) return <ErrorState message={(error as Error).message} />;
  if (!isLoading && !data?.length) return null;
  const sheet = buildPayrollSheet(data ?? []);

  return (
    <Card>
      <CardHeader
        title="Payroll Sheet"
        subtitle="PF, ESI, Professional Tax and TDS for every employee in this run"
        action={
          !isLoading && (
            <Button size="sm" variant="secondary" onClick={() => void downloadText(`payroll-sheet-${periodStart.slice(0, 7)}.csv`, csv([sheet.headers, ...sheet.rows, sheet.totals]))}>
              Download CSV
            </Button>
          )
        }
      />
      {isLoading ? (
        <LoadingRows />
      ) : (
        <div className="overflow-x-auto px-5 pb-4">
          <table className="w-full whitespace-nowrap text-right text-[12.5px]">
            <thead>
              <tr className="text-text-faint">
                {sheet.headers.map((h, i) => <th key={h} className={`px-2 py-2 ${i < 2 ? 'text-left' : ''}`}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {[...sheet.rows, sheet.totals].map((row, r) => (
                <tr key={r} className={`border-t border-border-soft ${r === sheet.rows.length ? 'font-semibold' : ''}`}>
                  {row.map((v, i) => <td key={i} className={`px-2 py-2 ${i < 2 ? 'text-left' : ''}`}>{show(v)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
