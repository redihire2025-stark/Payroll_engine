// Pure day counting for a pay period. All dates are 'YYYY-MM-DD' strings and
// are handled in UTC so the viewer's time zone can never shift a day.

export function datesBetween(start: string, end: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${start}T00:00:00Z`); t <= Date.parse(`${end}T00:00:00Z`); t += 86400000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

export interface PeriodInput {
  start: string;
  end: string;
  joinedOn: string;
  exitedOn: string | null;
  weeklyOffs: number[];
  holidays: Set<string>;
  /** Per-date roster override: true = off, false = working. */
  roster: Map<string, boolean>;
  attendance: Map<string, string>; // date -> status
  leaves: { start: string; end: string; paid: boolean }[]; // approved only
}

export interface PeriodSummary {
  calendarDays: number;
  outsideEmploymentDays: number;
  workingDays: number;
  present: number;
  late: number;
  halfDays: number;
  absent: number;
  paidLeave: number;
  unpaidLeave: number;
  unmarked: number;
  lopDays: number;
  payableDays: number;
}

export function summarisePeriod(input: PeriodInput): PeriodSummary {
  const dates = datesBetween(input.start, input.end);
  const s = { outsideEmploymentDays: 0, workingDays: 0, present: 0, late: 0, halfDays: 0, absent: 0, paidLeave: 0, unpaidLeave: 0, unmarked: 0 };
  for (const d of dates) {
    if (d < input.joinedOn || (input.exitedOn && d > input.exitedOn)) {
      s.outsideEmploymentDays += 1;
      continue;
    }
    const off = input.roster.get(d) ?? (input.weeklyOffs.includes(new Date(`${d}T00:00:00Z`).getUTCDay()) || input.holidays.has(d));
    if (off) continue;
    s.workingDays += 1;
    const leave = input.leaves.find((l) => l.start <= d && d <= l.end);
    const status = input.attendance.get(d);
    if (leave) {
      if (leave.paid) s.paidLeave += 1;
      else s.unpaidLeave += 1;
    } else if (status === 'absent') s.absent += 1;
    else if (status === 'half_day') s.halfDays += 1;
    else if (status === 'present' || status === 'late') {
      s.present += 1;
      if (status === 'late') s.late += 1;
    } else s.unmarked += 1;
  }
  const lopDays = s.absent + s.unpaidLeave + s.halfDays * 0.5;
  return { calendarDays: dates.length, ...s, lopDays, payableDays: dates.length - s.outsideEmploymentDays - lopDays };
}

/** April-March: months left including this one. */
export function monthsRemainingInFy(periodEnd: string): number {
  const month = Number(periodEnd.slice(5, 7));
  return month >= 4 ? 16 - month : 4 - month;
}

export function financialYearStart(periodEnd: string): string {
  const year = Number(periodEnd.slice(0, 4));
  return `${Number(periodEnd.slice(5, 7)) >= 4 ? year : year - 1}-04-01`;
}
