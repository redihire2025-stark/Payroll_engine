import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Field, Input } from '@/shared/ui/Input';
import { Button } from '@/shared/ui/Button';
import { callNetlifyFunction } from '@/shared/lib/netlifyFunctions';

const EMPTY = { companyName: '', contactName: '', email: '', phone: '', employeeCount: '', website: '' };
const WHATSAPP_URL = 'https://wa.me/918977787091?text=' + encodeURIComponent('Hello, I would like access to Payroll OS.');

export default function Register() {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bind = (key: keyof typeof EMPTY) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await callNetlifyFunction('request-access', form);
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send your request.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg px-6 py-12">
      <div className="w-full max-w-md rounded-2xl border border-border bg-white p-8 shadow-card">
        {sent ? (
          <div className="text-center">
            <h1 className="text-[19px] font-bold text-text">Request received</h1>
            <p className="mt-2 text-[13px] text-text-muted">
              The Redihire team will contact you. Once your workspace is ready, you will get an email with the sign-in link.
            </p>
          </div>
        ) : (
          <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
            <div>
              <h1 className="text-[19px] font-bold text-text">Request access to Payroll OS</h1>
              <p className="mt-1 text-[13px] text-text-muted">Tell us about your company and we will set it up for you.</p>
            </div>
            <Field label="Company name"><Input maxLength={120} required {...bind('companyName')} /></Field>
            <Field label="Your name"><Input maxLength={80} required {...bind('contactName')} /></Field>
            <Field label="Work email"><Input type="email" maxLength={160} required {...bind('email')} /></Field>
            <Field label="Phone or WhatsApp number"><Input type="tel" maxLength={20} required {...bind('phone')} /></Field>
            <Field label="Number of employees" hint="Optional"><Input type="number" min={1} {...bind('employeeCount')} /></Field>
            <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" {...bind('website')} />
            {error && <p className="text-[12.5px] text-danger">{error}</p>}
            <Button type="submit" variant="primary" className="w-full justify-center" disabled={busy}>
              {busy ? 'Sending…' : 'Request access'}
            </Button>
          </form>
        )}
        <p className="mt-6 text-center text-[12.5px] text-text-muted">
          Prefer to chat?{' '}
          <a href={WHATSAPP_URL} target="_blank" rel="noreferrer" className="font-semibold text-accent">WhatsApp 89777 87091</a>
          {' '}or email{' '}
          <a href="mailto:itsupport@redihire.com" className="font-semibold text-accent">itsupport@redihire.com</a>
        </p>
        <p className="mt-3 text-center text-[12.5px] text-text-faint">
          Already have an account? <Link to="/auth/login" className="font-semibold text-accent">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
