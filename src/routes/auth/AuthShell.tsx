import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { Field, Input } from '@/shared/ui/Input';

export const SUPPORT_EMAIL = 'itsupport@redihire.com';
const WHATSAPP_URL = 'https://wa.me/918977787091?text=' + encodeURIComponent('Hello, I need help with Payroll OS.');

const FEATURES = [
  ['Attendance and leave', 'Punch in, apply and approve from any phone.'],
  ['Payroll with PF, ESI, PT and TDS', 'See how every figure was worked out.'],
  ['Payslips for everyone', 'Employees download their own, any time.'],
];

function Logo() {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2} aria-hidden="true">
          <path d="M4 19V5a2 2 0 0 1 2-2h8l6 6v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" />
          <path d="M14 3v6h6" />
        </svg>
      </div>
      <span className="text-[18px] font-extrabold tracking-tight">Payroll OS</span>
    </div>
  );
}

/** Shared frame for the signed-out screens: brand header + bottom sheet on phones, split screen on desktop. */
export function AuthShell({ headline, children }: { headline: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen min-h-[100dvh] flex-col bg-white lg:flex-row">
      <aside className="relative overflow-hidden bg-gradient-to-br from-[#06403B] via-accent-strong to-accent px-6 pb-16 pt-7 text-white lg:flex lg:w-[46%] lg:flex-col lg:justify-between lg:p-14">
        <div aria-hidden="true" className="absolute -right-20 -top-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" />
        <div aria-hidden="true" className="absolute -bottom-28 -left-16 h-80 w-80 rounded-full bg-[#5EEAD4]/20 blur-3xl" />
        <div className="relative"><Logo /></div>
        <div className="relative mt-6 lg:mt-0 lg:max-w-md">
          <p className="text-[24px] font-bold leading-tight tracking-tight lg:text-[38px]">{headline}</p>
          <ul className="mt-9 hidden flex-col gap-5 lg:flex">
            {FEATURES.map(([title, detail]) => (
              <li key={title} className="flex gap-3.5">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/15 text-[12px]" aria-hidden="true">✓</span>
                <span>
                  <span className="block text-[15px] font-semibold">{title}</span>
                  <span className="block text-[13px] text-white/70">{detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative hidden text-[12px] text-white/60 lg:block">© {new Date().getFullYear()} Payroll OS · Redihire Global Services</p>
      </aside>

      <main className="relative -mt-7 flex flex-1 flex-col items-center rounded-t-[28px] bg-white px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-8 lg:mt-0 lg:justify-center lg:rounded-none lg:py-12">
        <div className="w-full max-w-[420px]">{children}</div>
        <p className="mt-auto pt-8 text-center text-[12.5px] text-text-faint lg:mt-8 lg:pt-0">
          Need help?{' '}
          <a href={WHATSAPP_URL} target="_blank" rel="noreferrer" className="inline-block py-2 font-semibold text-accent-strong">WhatsApp 89777 87091</a>
          {' · '}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="inline-block py-2 font-semibold text-accent-strong">Email us</a>
        </p>
      </main>
    </div>
  );
}

export function Heading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="text-[24px] font-extrabold tracking-tight text-text lg:text-[28px]">{title}</h1>
      {children && <p className="mt-2 text-[14px] leading-relaxed text-text-muted">{children}</p>}
    </div>
  );
}

// 16px text stops iPhones zooming in on focus; 48px height is an easy thumb target.
const FIELD = 'h-12 w-full !rounded-xl !text-[16px]';

export function AuthInput({ label, hint, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      <Input {...props} className={`${FIELD} ${props.className ?? ''}`} />
    </Field>
  );
}

export function PrimaryButton({ busy, busyLabel, children, disabled, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { busy: boolean; busyLabel: string }) {
  return (
    <button
      type="submit"
      {...props}
      disabled={busy || disabled}
      className="flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-accent-strong text-[15px] font-bold text-white shadow-[0_8px_20px_-8px_rgba(13,148,136,0.7)] transition hover:bg-[#096459] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
    >
      {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />}
      {busy ? busyLabel : children}
    </button>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  return message ? <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[13px] text-danger">{message}</p> : null;
}

export function TextButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...props} className="min-h-[44px] text-[13.5px] font-semibold text-accent-strong" />;
}
