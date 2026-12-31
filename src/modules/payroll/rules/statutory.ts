// Indian statutory defaults. Verify against current notifications before
// real use; a company can override any of them through payroll_rule_sets.
import type { EpfConfig } from './epf';
import type { TdsConfig } from './tds';
import type { ProfessionalTaxConfig } from './professionalTax';

export const NEW_REGIME: TdsConfig = {
  regime: 'new',
  standardDeduction: 75000,
  cessPercent: 4,
  rebate: { incomeLimit: 1200000, maxAmount: 60000, marginalRelief: true },
  surcharge: [{ above: 5000000, percent: 10 }, { above: 10000000, percent: 15 }, { above: 20000000, percent: 25 }],
  slabs: [
    { upTo: 400000, rate: 0 }, { upTo: 800000, rate: 5 }, { upTo: 1200000, rate: 10 },
    { upTo: 1600000, rate: 15 }, { upTo: 2000000, rate: 20 }, { upTo: 2400000, rate: 25 }, { upTo: null, rate: 30 },
  ],
};

export const OLD_REGIME: TdsConfig = {
  regime: 'old',
  standardDeduction: 50000,
  cessPercent: 4,
  rebate: { incomeLimit: 500000, maxAmount: 12500, marginalRelief: false },
  surcharge: [{ above: 5000000, percent: 10 }, { above: 10000000, percent: 15 }, { above: 20000000, percent: 25 }, { above: 50000000, percent: 37 }],
  slabs: [{ upTo: 250000, rate: 0 }, { upTo: 500000, rate: 5 }, { upTo: 1000000, rate: 20 }, { upTo: null, rate: 30 }],
};

/** Professional tax is a state levy. Only Karnataka ships built in; other states need a payroll_rule_sets row. */
export function professionalTaxFor(state: string | null): ProfessionalTaxConfig | null {
  const name = (state ?? '').trim();
  // Telangana First Schedule, entry 1: no higher February amount.
  if (/^(ts|tg|telangana)$/i.test(name)) return { state: 'TG', slabs: [{ upTo: 15000, amount: 0 }, { upTo: 20000, amount: 150 }, { upTo: null, amount: 200 }] };
  if (!/^(ka|karnataka)$/i.test(name)) return null;
  // Slabs are "up to and including", so 24,999 is nil and 25,000 is taxed.
  return { state: 'KA', slabs: [{ upTo: 24999, amount: 0 }, { upTo: null, amount: 200 }], februaryAmount: 300 };
}

/** EPF, EPS and EDLI wage ceiling: 15,000 until 16 Sep 2026, 25,000 from 17 Sep 2026 (S.O. 5109(E)). */
const PF_CEILING_CHANGE = '2026-09-17';
const PF_CEILING_OLD = 15000;
const PF_CEILING_NEW = 25000;

/** PF settings for a wage period ('YYYY-MM-DD' dates). */
export function epfDefaultFor(start: string, end: string): EpfConfig {
  const base = { employeePercent: 12, employerPercent: 12, applyCeiling: true };
  if (end < PF_CEILING_CHANGE) return { ...base, wageCeiling: PF_CEILING_OLD };
  if (start >= PF_CEILING_CHANGE) return { ...base, wageCeiling: PF_CEILING_NEW };
  const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86400000;
  const share = days(start, PF_CEILING_CHANGE) / (days(start, end) + 1);
  return { ...base, wageCeiling: PF_CEILING_NEW, earlier: { wageCeiling: PF_CEILING_OLD, share } };
}

/** Highest pension wage possible in a period, used by the ECR file. */
export function pfCeilingFor(start: string, end: string): number {
  const { wageCeiling, earlier } = epfDefaultFor(start, end);
  return earlier ? Math.round(earlier.share * earlier.wageCeiling + (1 - earlier.share) * wageCeiling) : wageCeiling;
}
export const ESI_DEFAULT = { employeePercent: 0.75, employerPercent: 3.25, eligibilityCeiling: 21000 };
