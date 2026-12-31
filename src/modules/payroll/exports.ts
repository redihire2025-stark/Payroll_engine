// Statutory and bank files. Pure string builders.
export interface PfRow { uan: string; name: string; gross: number; pfWage: number; employeePf: number; ncpDays: number }

/** EPFO ECR 2.0 text: one "#~#"-separated line per member. */
export function ecrText(rows: PfRow[], ceiling: number): string {
  return rows
    .map((r) => {
      const epsWage = Math.min(r.pfWage, ceiling);
      const eps = Math.round(epsWage * 0.0833);
      return [r.uan, r.name.toUpperCase(), Math.round(r.gross), r.pfWage, epsWage, epsWage, r.employeePf, eps, r.employeePf - eps, Math.ceil(r.ncpDays), 0].join('#~#');
    })
    .join('\n');
}

export function csv(rows: (string | number)[][]): string {
  return rows
    .map((row) =>
      row
        .map((v) => {
          let s = String(v);
          if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = `'${s}`; // no spreadsheet formula injection
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(',')
    )
    .join('\n');
}

export interface EsiRow { esiNumber: string; name: string; days: number; wages: number; exitedOn: string | null }

export function esiCsv(rows: EsiRow[]): string {
  return csv([
    ['IP Number', 'IP Name', 'No of Days', 'Total Monthly Wages', 'Reason Code', 'Last Working Day'],
    ...rows.map((r) => [r.esiNumber, r.name, Math.ceil(r.days), Math.round(r.wages), r.exitedOn ? 2 : r.days === 0 ? 1 : 0, r.exitedOn ?? '']),
  ]);
}
