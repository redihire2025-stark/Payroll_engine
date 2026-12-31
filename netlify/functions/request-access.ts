// Public "Request access" form. Saves the request and alerts Redihire.
// It creates no account and no company — see platform-admin.ts for that.

import type { Handler } from '@netlify/functions';
import { getSupabaseAdmin } from './_shared/supabaseAdmin';
import { sendEmail } from './_shared/resend';
import { json } from './_shared/http';
import { errorMessage } from './_shared/errors';
import { escapeHtml, parseAccessRequest, type AccessRequestInput } from './_shared/accessRequest';

const MAX_REQUESTS_PER_HOUR = 20;

export const handler: Handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return json({ ok: true });
  if (event.httpMethod !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const body = JSON.parse(event.body || '{}') as AccessRequestInput & { website?: string };
    if (body.website) return json({ ok: true }); // hidden field: only bots fill it

    const request = parseAccessRequest(body);
    const admin = getSupabaseAdmin();

    // Global cap so the form can't be used to flood the support inbox.
    const { count, error: countErr } = await admin
      .from('access_requests')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', new Date(Date.now() - 60 * 60 * 1000).toISOString());
    if (countErr) throw countErr;
    if ((count ?? 0) >= MAX_REQUESTS_PER_HOUR) return json({ error: 'We are receiving many requests. Please message us on WhatsApp.' });

    const { error } = await admin.from('access_requests').insert(request);
    // 23505: this email already has a pending request — nothing new to record or send.
    if (error?.code === '23505') return json({ ok: true });
    if (error) throw error;

    // The request is already saved, so a mail failure must not lose it.
    await sendEmail(
      process.env.ACCESS_REQUESTS_EMAIL ?? 'itsupport@redihire.com',
      `Payroll OS access request: ${request.company_name}`,
      `<p><strong>${escapeHtml(request.company_name)}</strong> has asked for access.</p>
       <p>Name: ${escapeHtml(request.contact_name)}<br>Email: ${escapeHtml(request.email)}<br>
       Phone: ${escapeHtml(request.phone)}<br>Employees: ${request.employee_count ?? 'not given'}</p>
       <p>Sign in and open /platform to approve or reject it.</p>`
    ).catch((err) => console.error('access request alert failed', errorMessage(err)));

    return json({ ok: true });
  } catch (err) {
    return json({ error: errorMessage(err) }, 500);
  }
};
