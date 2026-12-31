import type { RuleResult } from '../engine/types';

export interface EpfConfig {
  employeePercent: number; // e.g. 12
  employerPercent: number; // e.g. 12
  wageCeiling: number; // e.g. 15000 — PF is computed on min(basic, ceiling) unless employee opted for higher PF
  applyCeiling: boolean;
  /** Set when the ceiling changed inside the wage month: the earlier ceiling and the share of the month it covers. */
  earlier?: { wageCeiling: number; share: number };
}

export interface EpfContext {
  basicPlusDa: number;
}

export function calculateEpf(ctx: EpfContext, config: EpfConfig): RuleResult {
  let pfWage = ctx.basicPlusDa;
  if (config.applyCeiling) {
    const share = config.earlier?.share ?? 0;
    const before = Math.min(ctx.basicPlusDa, config.earlier?.wageCeiling ?? 0);
    pfWage = Math.round(share * before + (1 - share) * Math.min(ctx.basicPlusDa, config.wageCeiling));
  }
  const employeeAmount = Math.round(pfWage * (config.employeePercent / 100));
  const employerAmount = Math.round(pfWage * (config.employerPercent / 100));
  return {
    ruleKey: 'epf',
    employeeAmount,
    employerAmount,
    trace: { pfWage, employeePercent: config.employeePercent, employerPercent: config.employerPercent, applyCeiling: config.applyCeiling },
  };
}
