import type { RuleResult } from '../engine/types';

export interface PtSlab {
  upTo: number | null; // null = no upper bound
  amount: number;
}

export interface ProfessionalTaxConfig {
  state: string;
  slabs: PtSlab[]; // ordered ascending by upTo
  februaryAmount?: number; // replaces a non-zero slab amount in February
}

export interface ProfessionalTaxContext {
  grossWage: number;
  month?: number; // 1-12
}

// Example default: Karnataka-style slabs (illustrative; real slabs are state-specific and configured per company)
export function calculateProfessionalTax(ctx: ProfessionalTaxContext, config: ProfessionalTaxConfig): RuleResult {
  const slab = config.slabs.find((s) => s.upTo === null || ctx.grossWage <= s.upTo) ?? config.slabs[config.slabs.length - 1];
  let amount = slab ? slab.amount : 0;
  if (amount > 0 && ctx.month === 2 && config.februaryAmount) amount = config.februaryAmount;
  return {
    ruleKey: 'professional_tax',
    employeeAmount: amount,
    employerAmount: 0,
    trace: { state: config.state, grossWage: ctx.grossWage, slabAmount: amount },
  };
}
