import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardHeader } from '@/shared/ui/Card';
import { Button } from '@/shared/ui/Button';
import { Field, Input } from '@/shared/ui/Input';
import { ErrorState, LoadingRows } from '@/shared/ui/EmptyState';
import { approveRequest, createCompany, getPlatformOverview, rejectRequest, type PendingRequest } from '@/modules/platform/platformService';

const DEFAULT_SEATS = 50;
const EMPTY = { companyName: '', contactName: '', email: '', phone: '' };
const date = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const resultNote = (emailed: boolean) =>
  emailed ? 'Company created and the owner has been emailed.' : 'Company created, but the email failed. Please tell the owner to sign in.';

function RequestRow({ request, onDone }: { request: PendingRequest; onDone: (note: string) => void }) {
  const [seats, setSeats] = useState(String(DEFAULT_SEATS));
  const approve = useMutation({ mutationFn: () => approveRequest(request.id, Number(seats)), onSuccess: (r) => onDone(resultNote(r.emailed)) });
  const reject = useMutation({ mutationFn: () => rejectRequest(request.id), onSuccess: () => onDone('Request rejected.') });
  const busy = approve.isPending || reject.isPending;
  const error = (approve.error ?? reject.error) as Error | null;

  return (
    <div className="flex flex-wrap items-end justify-between gap-3 px-5 py-4">
      <div className="text-[12.5px] text-text-muted">
        <div className="text-[14px] font-semibold text-text">{request.company_name}</div>
        <div>{request.contact_name} · {request.email} · {request.phone}</div>
        <div>Employees: {request.employee_count ?? 'not given'} · Asked on {date(request.created_at)}</div>
        {error && <div className="text-danger">{error.message}</div>}
      </div>
      <div className="flex items-end gap-2">
        <Field label="User limit"><Input type="number" min={1} value={seats} onChange={(e) => setSeats(e.target.value)} className="w-24" /></Field>
        <Button variant="primary" size="sm" disabled={busy} onClick={() => confirm(`Create a workspace for ${request.company_name} (${request.email})?`) && approve.mutate()}>
          {approve.isPending ? 'Creating…' : 'Approve'}
        </Button>
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => confirm(`Reject the request from ${request.company_name}?`) && reject.mutate()}>
          Reject
        </Button>
      </div>
    </div>
  );
}

export default function Platform() {
  const queryClient = useQueryClient();
  const overview = useQuery({ queryKey: ['platform-overview'], queryFn: getPlatformOverview, retry: false });
  const [form, setForm] = useState(EMPTY);
  const [seats, setSeats] = useState(String(DEFAULT_SEATS));
  const [note, setNote] = useState<string | null>(null);
  const bind = (key: keyof typeof EMPTY) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });
  const done = (message: string) => {
    setNote(message);
    queryClient.invalidateQueries({ queryKey: ['platform-overview'] });
  };
  const create = useMutation({
    mutationFn: () => createCompany({ ...form, seatLimit: Number(seats) }),
    onSuccess: (r) => {
      setForm(EMPTY);
      done(resultNote(r.emailed));
    },
  });

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-[22px] font-bold text-text">Redihire: customers</h1>
        <Link to="/" className="text-[12.5px] font-semibold text-accent">← Back to the app</Link>
      </div>
      {note && <p className="text-[13px] font-semibold text-success">{note}</p>}
      {overview.error && <ErrorState message={(overview.error as Error).message} />}
      {overview.isLoading && <LoadingRows />}
      {overview.data && (
        <>
          <Card>
            <CardHeader title="Access requests" subtitle={`${overview.data.requests.length} waiting`} />
            <div className="flex flex-col divide-y divide-border-soft">
              {overview.data.requests.map((r) => <RequestRow key={r.id} request={r} onDone={done} />)}
            </div>
          </Card>

          <Card>
            <CardHeader title="Add a company" subtitle="For customers who contacted you on WhatsApp or email" />
            <form className="grid grid-cols-1 gap-3 px-5 py-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
              <Field label="Company name"><Input required {...bind('companyName')} /></Field>
              <Field label="Owner name"><Input required {...bind('contactName')} /></Field>
              <Field label="Owner email"><Input type="email" required {...bind('email')} /></Field>
              <Field label="Owner phone"><Input type="tel" required {...bind('phone')} /></Field>
              <Field label="User limit"><Input type="number" min={1} required value={seats} onChange={(e) => setSeats(e.target.value)} /></Field>
              <div className="flex items-end">
                <Button type="submit" variant="primary" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create company'}</Button>
              </div>
              {create.error && <p className="text-[12.5px] text-danger">{(create.error as Error).message}</p>}
            </form>
          </Card>

          <Card>
            <CardHeader title="Companies" subtitle={`${overview.data.companies.length} registered`} />
            <div className="overflow-x-auto px-5 pb-4">
              <table className="w-full text-left text-[12.5px] text-text-muted">
                <thead><tr><th className="py-2">Company</th><th>Owner</th><th>Since</th><th>Users / limit</th></tr></thead>
                <tbody>
                  {overview.data.companies.map((c) => (
                    <tr key={c.id} className="border-t border-border-soft">
                      <td className="py-2 font-semibold text-text">{c.name}</td>
                      <td>{c.ownerEmail}</td>
                      <td>{date(c.createdAt)}</td>
                      <td>{c.seatsUsed} / {c.seatLimit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
