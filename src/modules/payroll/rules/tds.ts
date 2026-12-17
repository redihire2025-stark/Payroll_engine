import type { RuleResult } from '../engine/types';

export interface TdsSlab {
  upTo: number | null;
  rate: number; // percent, applied to the portion of income within this slab
}

export interface TdsConfig {
  regime: 'new' | 'old';
  standardDeduction: number;
  cessPercent: number; // e.g. 4
  slabs: TdsSlab[]; // ascending, cumulative-bracket style
  rebate?: { incomeLimit: number; maxAmount: number; marginalRelief: boolean }; // section 87A
  surcharge?: { above: number; percent: number }[];
}

export interface TdsContext {
  projectedAnnualTaxableIncome: number; // gross annualized, minus declared exemptions upstream
  monthsRemainingInYear: number; // for spreading remaining liability across remaining pay cycles
  tdsAlreadyDeductedThisYear: number;
}

function slabTax(income: number, slabs: TdsSlab[]): number {
  let tax = 0;
  let lower = 0;
  for (const slab of slabs) {
    const upper = slab.upTo ?? Infinity;
    if (income > lower) {
      const taxableInSlab = Math.min(income, upper) - lower;
      tax += taxableInSlab * (slab.rate / 100);
    }
    lower = upper;
    if (income <= upper) break;
  }
  return tax;
}

export function calculateTds(ctx: TdsContext, config: TdsConfig): RuleResult {
  const taxableIncome = Math.max(0, ctx.projectedAnnualTaxableIncome - config.standardDeduction);
  let baseTax = slabTax(taxableIncome, config.slabs);
  const rebate = config.rebate;
  if (rebate) {
    if (taxableIncome <= rebate.incomeLimit) baseTax = Math.max(0, baseTax - rebate.maxAmount);
    // just over the limit, tax can never exceed the income above the limit
    else if (rebate.marginalRelief) baseTax = Math.min(baseTax, taxableIncome - rebate.incomeLimit);
  }
  const bands = config.surcharge ?? [];
  const band = [...bands].reverse().find((b) => taxableIncome > b.above);
  if (band) {
    const lowerPercent = bands[bands.indexOf(band) - 1]?.percent ?? 0;
    const atThreshold = slabTax(band.above, config.slabs) * (1 + lowerPercent / 100);
    baseTax = Math.min(baseTax * (1 + band.percent / 100), atThreshold + (taxableIncome - band.above)); // marginal relief
  }
  const cess = baseTax * (config.cessPercent / 100);
  const annualTax = Math.round(baseTax + cess);
  const remainingTax = Math.max(0, annualTax - ctx.tdsAlreadyDeductedThisYear);
  const monthlyTds = ctx.monthsRemainingInYear > 0 ? Math.round(remainingTax / ctx.monthsRemainingInYear) : 0;
  return {
    ruleKey: 'tds',
    employeeAmount: monthlyTds,
    employerAmount: 0,
    trace: { taxableIncome, baseTax: Math.round(baseTax), cess: Math.round(cess), annualTax, monthlyTds },
  };
}
