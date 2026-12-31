import { callNetlifyFunction } from '@/shared/lib/netlifyFunctions';

/** Recipient and authorization are resolved server-side — see notify-payslip-ready.ts. */
export async function sendPayslipReadyEmail(payslipId: string): Promise<void> {
  await callNetlifyFunction('notify-payslip-ready', { payslipId });
}

/** Recipient and authorization are resolved server-side — see notify-leave-decision.ts. */
export async function sendLeaveDecisionEmail(leaveRequestId: string, decision: 'approved' | 'rejected'): Promise<void> {
  await callNetlifyFunction('notify-leave-decision', { leaveRequestId, decision });
}
