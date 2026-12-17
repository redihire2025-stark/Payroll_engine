import { useParams } from 'react-router-dom';
import { PayslipDocument } from '@/modules/payslip/PayslipDocument';
import { EmptyState } from '@/shared/ui/EmptyState';
import { useSession } from '@/shared/lib/session';

/**
 * Standalone, chrome-free payslip document for PDF export — what
 * payroll_admin/finance download and what payslip-generate (Edge Function)
 * would render server-side in production. No sidebar, no topbar, no app
 * shell: just the document, sized for A4/Letter printing.
 *
 * Not wrapped in ProtectedRoute (see App.tsx) — RLS on payroll_items is the
 * real access boundary here, not client-side routing, per
 * docs/architecture/07-security-rls.md.
 */
export default function PayslipPrint() {
  const { id, employeeId } = useParams();
  const { user, loading: sessionLoading } = useSession();

  if (sessionLoading) return null;
  if (!user) return <div className="p-10"><EmptyState title="Sign in required" description="Sign in to view this payslip." /></div>;
  if (!id || !employeeId) return null;

  return (
    <div className="min-h-screen bg-white p-8 print:p-0">
      <div className="mx-auto max-w-3xl"><PayslipDocument runId={id} employeeId={employeeId} /></div>
    </div>
  );
}
