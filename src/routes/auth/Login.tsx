import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthShell, AuthInput, ErrorNote, Heading, PrimaryButton, TextButton } from './AuthShell';
import { useSession, landingRouteFor, resolveSessionUser, type SessionUser } from '@/shared/lib/session';
import { requestLoginOtp, verifyOtp, signInWithPassword, checkMustChangePassword, setPassword } from '@/modules/identity/authService';

type Step = 'email' | 'code' | 'set-password';
type Mode = 'otp' | 'password';

export default function Login() {
  const navigate = useNavigate();
  const { login } = useSession();
  const [step, setStep] = useState<Step>('email');
  const [mode, setMode] = useState<Mode>('otp');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPasswordInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pendingUser, setPendingUser] = useState<SessionUser | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  function friendlyError(err: unknown, fallback: string) {
    const message = err instanceof Error ? err.message : fallback;
    return message.includes('relation') || message.includes('schema')
      ? "Signed in, but your organization's database schema isn't set up yet — apply the Supabase migrations first, then try again."
      : message;
  }

  async function finishLogin(authUserId: string, userEmail: string) {
    // Resolve which company role(s) this account was granted — what decides Admin Console vs Employee app.
    const user = await resolveSessionUser(authUserId, userEmail);
    if (!user) {
      setError("You're signed in, but no organization role is set up for this email yet. Ask your admin to grant you a portal seat.");
      return;
    }

    if (await checkMustChangePassword(authUserId)) {
      setPendingUser(user);
      setStep('set-password');
      return;
    }

    login(user);
    navigate(landingRouteFor(user));
  }

  async function handleSendCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await requestLoginOtp(email);
      setStep('code');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the code. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const session = await verifyOtp(email, code);
      if (!session?.user) throw new Error('Verification succeeded but no session was returned.');
      await finishLogin(session.user.id, email);
    } catch (err) {
      setError(friendlyError(err, 'Could not verify that code.'));
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const session = await signInWithPassword(email, password);
      if (!session?.user) throw new Error('Sign-in succeeded but no session was returned.');
      await finishLogin(session.user.id, email);
    } catch (err) {
      setError(friendlyError(err, 'Incorrect email or password.'));
    } finally {
      setBusy(false);
    }
  }

  async function handleSetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) return setError('Password must be at least 8 characters.');
    if (newPassword !== confirmPassword) return setError('Passwords do not match.');
    setBusy(true);
    try {
      await setPassword(newPassword);
      login(pendingUser!);
      navigate(landingRouteFor(pendingUser!));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not set your password.');
    } finally {
      setBusy(false);
    }
  }

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
  };

  return (
    <AuthShell headline="Payroll you can explain to any auditor.">
      {step === 'email' && (
        <>
          <Heading title="Welcome back">Sign in to Payroll OS with your work email.</Heading>

          <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-bg p-1" role="group" aria-label="Sign-in method">
            {(['otp', 'password'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => switchMode(m)}
                className={`h-11 rounded-lg text-[13.5px] font-semibold transition ${mode === m ? 'bg-white text-text shadow-card' : 'text-text-muted'}`}
              >
                {m === 'otp' ? 'Email code' : 'Password'}
              </button>
            ))}
          </div>

          <form className="flex flex-col gap-4" onSubmit={mode === 'otp' ? handleSendCode : handlePasswordSignIn}>
            <AuthInput label="Work email" type="email" autoComplete="email" autoCapitalize="none" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
            {mode === 'password' && (
              <div>
                <AuthInput label="Password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPasswordInput(e.target.value)} required />
                <div className="flex justify-end">
                  <TextButton onClick={() => setShowPassword((v) => !v)}>{showPassword ? 'Hide password' : 'Show password'}</TextButton>
                </div>
              </div>
            )}
            <ErrorNote message={error} />
            {mode === 'otp' ? (
              <PrimaryButton busy={busy} busyLabel="Sending code…" disabled={!email}>Send code</PrimaryButton>
            ) : (
              <PrimaryButton busy={busy} busyLabel="Signing in…" disabled={!email || !password}>Sign in</PrimaryButton>
            )}
            {mode === 'otp' && <p className="text-center text-[12.5px] text-text-faint">No password needed. We email you a 6-digit code.</p>}
          </form>

          <div className="mt-7 rounded-2xl border border-border bg-bg p-4">
            <p className="text-[13.5px] font-semibold text-text">New organization?</p>
            <p className="mt-0.5 text-[12.5px] text-text-muted">Joining your company? Ask your HR admin for access instead.</p>
            <Link to="/auth/register" className="mt-3 flex h-11 items-center justify-center rounded-xl border border-accent bg-white text-[14px] font-bold text-accent-strong">
              Request access
            </Link>
          </div>
        </>
      )}

      {step === 'code' && (
        <>
          <Heading title="Check your email">
            We sent a 6-digit code to <span className="break-all font-semibold text-text">{email}</span>.
          </Heading>
          <form className="flex flex-col gap-4" onSubmit={handleVerifyCode}>
            <AuthInput label="One-time code" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6} placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required className="text-center !text-[24px] font-bold tracking-[0.5em]" />
            <ErrorNote message={error} />
            <PrimaryButton busy={busy} busyLabel="Verifying…" disabled={code.length < 6}>Verify and sign in</PrimaryButton>
            <TextButton onClick={() => { setStep('email'); setCode(''); setError(null); }}>← Use a different email</TextButton>
          </form>
        </>
      )}

      {step === 'set-password' && (
        <>
          <Heading title="Set a password">So that next time you can also sign in without an email code.</Heading>
          <form className="flex flex-col gap-4" onSubmit={handleSetPassword}>
            <AuthInput label="New password" hint="At least 8 characters" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={8} />
            <AuthInput label="Confirm password" type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength={8} />
            <ErrorNote message={error} />
            <PrimaryButton busy={busy} busyLabel="Saving…" disabled={!newPassword || !confirmPassword}>Set password and continue</PrimaryButton>
          </form>
        </>
      )}
    </AuthShell>
  );
}
