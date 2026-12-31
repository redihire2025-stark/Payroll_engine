import { useQuery } from '@tanstack/react-query';
import { EmptyState, ErrorState, LoadingRows } from '@/shared/ui/EmptyState';
import { useSession } from '@/shared/lib/session';
import { formatINR } from '@/shared/lib/format';
import { KIND_LABELS, listMembers, listPolicies } from '@/modules/insurance/insuranceService';

export function InsurancePanel() {
  const { user } = useSession();
  const query = useQuery({
    queryKey: ['my-insurance', user!.employeeId],
    queryFn: async () => {
      const [policies, members] = await Promise.all([listPolicies(user!.companyId), listMembers(user!.companyId, user!.employeeId)]);
      return members.map((m) => ({ m, p: policies.find((p) => p.id === m.policyId) })).filter((x) => x.p);
    },
  });
  if (query.error) return <ErrorState message={(query.error as Error).message} />;
  if (!query.data) return <LoadingRows />;
  if (!query.data.length) return <EmptyState title="No insurance on record" description="Ask HR if you expect to be covered." />;
  return (
    <div className="flex flex-col gap-3">
      {query.data.map(({ m, p }) => (
        <div key={m.id} className="rounded-xl border border-border bg-surface p-4 text-[12.5px]">
          <div className="text-[13.5px] font-semibold text-text">{KIND_LABELS[p!.kind]}</div>
          <div className="mt-1 text-text-muted">{p!.insurer} · Policy {p!.policyNumber}</div>
          <div className="mt-1 text-text-muted">Cover {formatINR(p!.sumInsured)} · {p!.startDate} to {p!.endDate ?? 'ongoing'}</div>
          {m.memberId && <div className="mt-1 text-text-muted">Member ID {m.memberId}</div>}
          {m.dependents && <div className="mt-1 text-text-muted">Also covered: {m.dependents}</div>}
          <div className="mt-1 text-text-muted">From your salary: {formatINR(m.employeeMonthly)} a month</div>
        </div>
      ))}
    </div>
  );
}
