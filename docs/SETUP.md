# Setup: web and Android

## 1. Database
In Supabase, open the SQL Editor and run the files in `supabase/migrations/` in number order.
If your database already has 0001-0025, run only:

1. `0026_team_lead_role.sql` (on its own, first)
2. `0027_hardening_and_month_end.sql`

Back up first, and try it on a staging project if you have live data. After 0027,
employees can no longer write attendance rows directly, so deploy the new web app
at the same time.

## 2. Netlify environment variables

| Key | Note |
|---|---|
| `VITE_SUPABASE_URL` | project URL |
| `VITE_SUPABASE_ANON_KEY` | anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | server only |
| `BANK_DETAILS_ENCRYPTION_KEY` | long random text. Keep it safe: changing it makes saved bank details unreadable |
| `RESEND_API_KEY` | email |

Redeploy after changing any of them.

## 3. Create the five accounts
Put `VITE_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SEED_PASSWORD` (10+ characters) and
optionally `SEED_EMAIL_DOMAIN` in `.env.local` (never commit it), then:

    npm ci
    node --env-file=.env.local scripts/seed.mjs

| Login | Role |
|---|---|
| admin@<domain> | Company owner |
| hr@<domain> | HR |
| manager@<domain> | Manager |
| teamlead@<domain> | Team lead |
| employee@<domain> | Employee |

On the login page choose **Sign in with a password instead**. With the default
`example.com` domain, email codes and password reset will not arrive, so use a domain
you own for anything real. The seed makes a "Demo Company"; use it for testing.

## 4. Android app
Add three GitHub repository secrets (Settings > Secrets and variables > Actions):
`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_API_BASE_URL` (your Netlify
site address, such as `https://yoursite.netlify.app`).

Then Actions > **Android APK** > Run workflow, and download the APK from the run page.
To build on your own machine instead: Node 22, JDK 21 and Android Studio, then
`npm run android` and `npx cap open android`.

The APK is debug-signed, for testing on your own phones. For Google Play you also need:
a signed release bundle (Android Studio > Build > Generate Signed Bundle), your own
app icon, a privacy policy that mentions location use, and a Play developer account.
The app ID is `in.payrollos.ess`; change it before the first upload if you want another.

## 5. Monthly routine
1. Attendance: fix corrections, import biometric CSV (`employee_code,date,in,out`).
2. Month End: check the summary, add one-off pay or deductions, then **Lock month**.
3. Payroll: New Payroll Run, read the warnings, review, approve, lock.
4. Download bank, PF and ESI files, generate payslips, mark paid.

If you start mid-year, enter each person's salary and TDS already paid this year under
**Month End > Tax opening balances** before the first run. Without it, TDS is estimated.

## Office location
Attendance > Rules: stand in the office, press **Use my current location** for the
branch, then tick **Only allow punches within the office area**.

## Check before paying real salaries
- Have an accountant verify tax, PF, ESI, professional tax and gratuity figures.
- Professional tax is built in for Karnataka only.
- Biometric devices are supported by CSV import, not a live connection.
- Compare one month's results with your current payroll before switching.
