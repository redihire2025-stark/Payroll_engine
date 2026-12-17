import { useQuery } from '@tanstack/react-query';
import { EmptyState, ErrorState, LoadingRows } from '@/shared/ui/EmptyState';
import { loadPayslipModel } from './payslipData';
import { layoutPayslip, PAGE } from './payslipLayout';

/** The payslip on screen: the same drawing instructions as the PDF, rendered as SVG. */
export function PayslipDocument({ runId, employeeId }: { runId: string; employeeId: string }) {
  const query = useQuery({ queryKey: ['payslip', runId, employeeId], queryFn: () => loadPayslipModel(runId, employeeId) });

  if (query.error) return <ErrorState message={(query.error as Error).message} />;
  if (query.isLoading) return <LoadingRows />;
  if (!query.data) return <EmptyState title="Payslip not available" description="Payroll has not been calculated for this employee." />;

  const { ops, height } = layoutPayslip(query.data);
  return (
    <svg viewBox={`0 0 ${PAGE.width} ${height}`} className="block h-auto w-full bg-white" style={{ fontFamily: 'PayslipUbuntu, sans-serif' }} role="img" aria-label={`Payslip for ${query.data.month}`}>
      {ops.map((op, i) => {
        if (op.type === 'rect') return <rect key={i} x={op.x} y={op.y} width={op.w} height={op.h} rx={op.radius} fill={op.fill ?? 'none'} stroke={op.stroke} strokeWidth={0.75} />;
        if (op.type === 'line') return <line key={i} x1={op.x1} y1={op.y1} x2={op.x2} y2={op.y2} stroke={op.color} strokeWidth={op.width} strokeDasharray={op.dashed ? '1.8 0.9' : undefined} />;
        if (op.type === 'logo') return <image key={i} x={op.x} y={op.y} width={op.w} height={op.h} href={op.url} preserveAspectRatio="xMinYMid meet" />;
        return (
          <text key={i} x={op.x} y={op.y} fontSize={op.size} fontWeight={op.bold ? 700 : 400} textAnchor={op.anchor ?? 'start'} xmlSpace="preserve">
            {op.runs.map((r, j) => <tspan key={j} fill={r.color}>{r.text}</tspan>)}
          </text>
        );
      })}
    </svg>
  );
}
