import { callNetlifyFunction } from '@/shared/lib/netlifyFunctions';

export interface PendingRequest {
  id: string;
  company_name: string;
  contact_name: string;
  email: string;
  phone: string;
  employee_count: number | null;
  created_at: string;
}

export interface CustomerCompany {
  id: string;
  name: string;
  createdAt: string;
  ownerEmail: string;
  seatsUsed: number;
  seatLimit: number;
}

/** Only decides whether to show the menu link; platform-admin.ts does the real check. */
export const isPlatformAdmin = (email?: string) => email?.toLowerCase() === 'itsupport@redihire.com';

export const getPlatformOverview = () =>
  callNetlifyFunction<{ requests: PendingRequest[]; companies: CustomerCompany[] }>('platform-admin', { action: 'overview' });

export const approveRequest = (requestId: string, seatLimit: number) =>
  callNetlifyFunction<{ emailed: boolean }>('platform-admin', { action: 'approve', requestId, seatLimit });

export const rejectRequest = (requestId: string) => callNetlifyFunction('platform-admin', { action: 'reject', requestId });

export const createCompany = (input: { companyName: string; contactName: string; email: string; phone: string; seatLimit: number }) =>
  callNetlifyFunction<{ emailed: boolean }>('platform-admin', { action: 'create', ...input });
