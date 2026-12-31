import { useState } from 'react';
import { Link } from 'react-router-dom';
import { callNetlifyFunction } from '@/shared/lib/netlifyFunctions';
import { AuthShell, AuthInput, ErrorNote, Heading, PrimaryButton } from './AuthShell';

const EMPTY = { companyName: '', contactName: '', email: '', phone: '', employeeCount: '', website: '' };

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
    <AuthShell headline="Set up payroll with help from our team.">
      {sent ? (
        <div role="status">
          <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-success-soft text-[28px] text-success" aria-hidden="true">✓</div>
          <Heading title="Request received">Thank you. Here is what happens next.</Heading>
          <ol className="flex flex-col gap-3">
            {['The Redihire team contacts you.', 'We set up your company workspace.', 'You get an email with your sign-in link.'].map((text, i) => (
              <li key={text} className="flex items-center gap-3 rounded-xl bg-bg p-4 text-[13.5px] text-text">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[12.5px] font-bold text-accent-strong">{i + 1}</span>
                {text}
              </li>
            ))}
          </ol>
          <Link to="/auth/login" className="mt-6 flex h-[52px] items-center justify-center rounded-xl border border-border text-[15px] font-bold text-text">
            Back to sign in
          </Link>
        </div>
      ) : (
        <>
          <Heading title="Request access">Tell us about your company. It takes about a minute.</Heading>
          <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
            <AuthInput label="Company name" autoComplete="organization" maxLength={120} required {...bind('companyName')} />
            <AuthInput label="Your name" autoComplete="name" maxLength={80} required {...bind('contactName')} />
            <AuthInput label="Work email" type="email" autoComplete="email" autoCapitalize="none" maxLength={160} required {...bind('email')} />
            <AuthInput label="Phone or WhatsApp number" type="tel" autoComplete="tel" maxLength={20} required {...bind('phone')} />
            <AuthInput label="Number of employees (optional)" type="number" inputMode="numeric" min={1} {...bind('employeeCount')} />
            <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" {...bind('website')} />
            <ErrorNote message={error} />
            <PrimaryButton busy={busy} busyLabel="Sending…">Request access</PrimaryButton>
          </form>
          <p className="mt-5 text-center text-[13.5px] text-text-muted">
            Already have an account? <Link to="/auth/login" className="inline-block py-2 font-bold text-accent-strong">Sign in</Link>
          </p>
        </>
      )}
    </AuthShell>
  );
}
