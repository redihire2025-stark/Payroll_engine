// Indian statutory defaults. Verify against current notifications before
// real use; a company can override any of them through payroll_rule_sets.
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

export const EPF_DEFAULT = { employeePercent: 12, employerPercent: 12, wageCeiling: 15000, applyCeiling: true };
export const ESI_DEFAULT = { employeePercent: 0.75, employerPercent: 3.25, eligibilityCeiling: 21000 };
