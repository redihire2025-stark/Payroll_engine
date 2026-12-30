import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardHeader } from '@/shared/ui/Card';
import { ErrorState } from '@/shared/ui/EmptyState';
import { getLwfConfig, saveLwfConfig } from '@/modules/payroll/lwfSettings';
import type { LwfConfig } from '@/modules/payroll/rules/lwf';

export function LwfCard({ companyId, employees }: { companyId: string; employees: { id: string; name: string }[] }) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['lwf', companyId], queryFn: () => getLwfConfig(companyId) });
  const save = useMutation({
    mutationFn: (next: LwfConfig) => saveLwfConfig(companyId, next),
    onSuccess: () => client.invalidateQueries({ queryKey: ['lwf', companyId] }),
  });
  const config = query.data;
  const error = query.error || save.error;
  if (!config) return error ? <ErrorState message={(error as Error).message} /> : null;
  const toggleExempt = (id: string) =>
    save.mutate({ ...config, exempt: config.exempt.includes(id) ? config.exempt.filter((x) => x !== id) : [...config.exempt, id] });

  return (
    <Card>
      <CardHeader title="Labour Welfare Fund" subtitle={`₹${config.employee} from the employee and ₹${config.employer} from the employer, in December's payroll (Telangana rates)`} />
      <div className="flex flex-col gap-3 px-5 pb-5 text-[13px]">
        {error && <ErrorState message={(error as Error).message} />}
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" checked={config.enabled} disabled={save.isPending} onChange={(e) => save.mutate({ ...config, enabled: e.target.checked })} />
          Deduct LWF for this company
        </label>
        <p className="text-[12px] text-text-faint">
          Turn on only if your establishment is in Telangana and covered by the Act. Part-timers and interns are skipped. Tick anyone else who is exempt,
          such as managerial staff and supervisors paid over ₹1,600 a month.
        </p>
        {config.enabled && (
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {employees.map((e) => (
              <label key={e.id} className="flex items-center gap-1.5">
                <input type="checkbox" checked={config.exempt.includes(e.id)} disabled={save.isPending} onChange={() => toggleExempt(e.id)} />
                {e.name} is exempt
              </label>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
