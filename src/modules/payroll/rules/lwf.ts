// Labour Welfare Fund: a small flat amount once a year. Off until a company
// turns it on, because coverage depends on the state, the establishment and
// each employee's role. Defaults are Telangana's (Act 34 of 1987, s.10).

export interface LwfConfig {
  enabled: boolean;
  employee: number;
  employer: number;
  /** 1-12: the payroll month it is deducted in. */
  month: number;
  /** Employees the company has marked exempt, e.g. managerial staff. */
  exempt: string[];
}

export const LWF_DEFAULT: LwfConfig = { enabled: false, employee: 2, employer: 5, month: 12, exempt: [] };

export interface LwfPerson { id: string; employmentType: string; joinedOn: string }

/** Part-timers, interns, anyone marked exempt and anyone with under 30 days by period end are left out. */
export function lwfApplies(config: LwfConfig, person: LwfPerson, periodEnd: string): boolean {
  if (!config.enabled || Number(periodEnd.slice(5, 7)) !== config.month) return false;
  if (config.exempt.includes(person.id) || ['part_time', 'intern'].includes(person.employmentType)) return false;
  return (Date.parse(periodEnd) - Date.parse(person.joinedOn)) / 86_400_000 + 1 >= 30;
}
