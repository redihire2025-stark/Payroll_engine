// Transactional email — currently just the registration welcome email.
// Distinct from send-otp: that's a fixed template with its own function;
// this one takes arbitrary subject/html from the caller, so it requires a
// real signed-in session (see _shared/auth.ts) rather than being an open
// relay for this app's Resend account. Notifications that need to reach
// someone other than the caller (leave decisions, payslip-ready) go
// through their own dedicated, authorization-checked functions instead —
// see notify-leave-decision.ts / notify-payslip-ready.ts.

import type { Handler } from '@netlify/functions';
import { sendEmail } from './_shared/resend';
import { getSupabaseAdmin } from './_shared/supabaseAdmin';
import { requireAuthenticatedUser } from './_shared/auth';
import { json } from './_shared/http';
import { errorMessage } from './_shared/errors';

interface SendNotificationRequest {
  to?: string | string[];
  subject?: string;
  html?: string;
}

export const handler: Handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return json({ ok: true });
  if (event.httpMethod !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const userId = await requireAuthenticatedUser(event);
    const body = JSON.parse(event.body || '{}') as SendNotificationRequest;
    if (!body.to || !body.subject || !body.html) {
      return json({ error: 'to, subject and html are required' });
    }
    // Only ever to the caller's own address: otherwise any signed-up account
    // could use this to send arbitrary mail from our domain.
    const { data, error } = await getSupabaseAdmin().auth.admin.getUserById(userId);
    if (error || !data.user?.email) throw new Error('Could not load your account.');
    if (body.to !== data.user.email) return json({ error: 'You can only send this to your own email.' });
    await sendEmail(body.to, body.subject, body.html);
    return json({ ok: true });
  } catch (err) {
    return json({ error: errorMessage(err) }, 500);
  }
};
