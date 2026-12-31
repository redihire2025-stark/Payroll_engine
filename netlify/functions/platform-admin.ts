// Redihire-only actions: list access requests and companies, approve or
// reject a request, or add a company directly. This is now the only way a
// company gets created. It deliberately returns account and usage figures
// only — never another company's employee or payroll data.

import type { Handler } from '@netlify/functions';
import { randomUUID } from 'node:crypto';
import { getSupabaseAdmin } from './_shared/supabaseAdmin';
import { requireAuthenticatedUser } from './_shared/auth';
import { sendEmail } from './_shared/resend';
import { json } from './_shared/http';
import { errorMessage } from './_shared/errors';
import { escapeHtml, parseAccessRequest, type AccessRequest, type AccessRequestInput } from './_shared/accessRequest';

type Admin = ReturnType<typeof getSupabaseAdmin>;

interface PlatformRequest extends AccessRequestInput {
  action?: 'overview' | 'approve' | 'reject' | 'create';
  requestId?: string;
  seatLimit?: number;
}

async function requirePlatformAdmin(admin: Admin, userId: string) {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  const email = data?.user?.email?.toLowerCase();
  const allowed = (process.env.PLATFORM_ADMIN_EMAILS ?? 'itsupport@redihire.com')
    .split(',')
    .map((e) => e.trim().toLowerCase());
  if (error || !email || !data.user.email_confirmed_at || !allowed.includes(email)) {
    throw new Error('Only a Redihire administrator can do this.');
  }
}

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 60);
}

/** Creates the owner login and the company; removes both again if any step fails. */
async function createWorkspace(admin: Admin, request: AccessRequest, seatLimit: number): Promise<string> {
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: request.email,
    email_confirm: true,
    password: randomUUID(), // never shared — the owner signs in with an emailed code
  });
  if (createErr || !created?.user) throw new Error(createErr?.message ?? 'Could not create the owner login.');
  const userId = created.user.id;
  let companyId: string | null = null;

  try {
    const { error: userErr } = await admin
      .from('platform_users')
      .upsert({ id: userId, email: request.email, full_name: request.contact_name }, { onConflict: 'id' });
    if (userErr) throw userErr;

    const { data: company, error: companyErr } = await admin
      .from('companies')
      .insert({ name: request.company_name, legal_name: request.company_name, country_code: 'IN', slug: slugify(request.company_name) })
      .select('id')
      .single();
    if (companyErr) throw companyErr;
    companyId = company.id as string;

    const { error: settingsErr } = await admin.from('company_settings').insert({ company_id: companyId, employee_seat_limit: seatLimit });
    if (settingsErr) throw settingsErr;

    const { error: roleErr } = await admin.from('user_company_roles').insert({ user_id: userId, company_id: companyId, role: 'company_owner' });
    if (roleErr) throw roleErr;
    return companyId;
  } catch (err) {
    if (companyId) await admin.from('companies').delete().eq('id', companyId);
    await admin.auth.admin.deleteUser(userId);
    throw err;
  }
}

async function sendReadyEmail(request: AccessRequest) {
  const site = process.env.URL ?? 'https://rpayroll.netlify.app';
  await sendEmail(
    request.email,
    `Your Payroll OS workspace for ${request.company_name} is ready`,
    `<p>Hello ${escapeHtml(request.contact_name)},</p>
     <p>Redihire has set up <strong>${escapeHtml(request.company_name)}</strong> on Payroll OS.</p>
     <p>Sign in at <a href="${site}/auth/login">${site}/auth/login</a> with this email address. We will email you a one-time code.</p>`
  );
}

async function overview(admin: Admin) {
  const [requests, companies, owners, settings, usage] = await Promise.all([
    admin.from('access_requests').select('*').eq('status', 'pending').order('created_at'),
    admin.from('companies').select('id, name, created_at').order('created_at', { ascending: false }),
    admin.from('user_company_roles').select('company_id, user:user_id (email)').eq('role', 'company_owner'),
    admin.from('company_settings').select('company_id, employee_seat_limit'),
    admin.from('company_seat_usage').select('company_id, seats_used'),
  ]);
  const failed = [requests, companies, owners, settings, usage].find((r) => r.error);
  if (failed?.error) throw failed.error;

  return {
    requests: requests.data ?? [],
    companies: (companies.data ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      createdAt: c.created_at,
      ownerEmail: (owners.data?.find((o) => o.company_id === c.id)?.user as unknown as { email: string } | null)?.email ?? '',
      seatsUsed: usage.data?.find((u) => u.company_id === c.id)?.seats_used ?? 0,
      seatLimit: settings.data?.find((s) => s.company_id === c.id)?.employee_seat_limit ?? 0,
    })),
  };
}

export const handler: Handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return json({ ok: true });
  if (event.httpMethod !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const userId = await requireAuthenticatedUser(event);
    const admin = getSupabaseAdmin();
    await requirePlatformAdmin(admin, userId);
    const body = JSON.parse(event.body || '{}') as PlatformRequest;

    if (body.action === 'overview') return json(await overview(admin));

    if (body.action === 'reject') {
      const { error } = await admin
        .from('access_requests')
        .update({ status: 'rejected', decided_at: new Date().toISOString() })
        .eq('id', body.requestId ?? '')
        .eq('status', 'pending');
      if (error) throw error;
      return json({ ok: true });
    }

    if (body.action !== 'approve' && body.action !== 'create') return json({ error: 'Unknown action' });
    const seatLimit = Number(body.seatLimit);
    if (!Number.isInteger(seatLimit) || seatLimit < 1 || seatLimit > 100000) return json({ error: 'Enter a user limit of 1 or more.' });

    let request: AccessRequest;
    if (body.action === 'create') {
      request = parseAccessRequest(body);
    } else {
      // Claim the request first so two clicks can't create two companies.
      const { data, error } = await admin
        .from('access_requests')
        .update({ status: 'approved', decided_at: new Date().toISOString() })
        .eq('id', body.requestId ?? '')
        .eq('status', 'pending')
        .select('company_name, contact_name, email, phone, employee_count')
        .maybeSingle();
      if (error) throw error;
      if (!data) return json({ error: 'This request was already handled.' });
      request = data as AccessRequest;
    }

    try {
      const companyId = await createWorkspace(admin, request, seatLimit);
      if (body.action === 'approve') {
        await admin.from('access_requests').update({ company_id: companyId }).eq('id', body.requestId ?? '');
      }
    } catch (err) {
      if (body.action === 'approve') {
        await admin.from('access_requests').update({ status: 'pending', decided_at: null }).eq('id', body.requestId ?? '');
      }
      throw err;
    }

    const emailed = await sendReadyEmail(request).then(() => true, () => false);
    return json({ ok: true, emailed });
  } catch (err) {
    return json({ error: errorMessage(err) }, 500);
  }
};
