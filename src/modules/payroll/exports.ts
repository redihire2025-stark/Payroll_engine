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

/** Column headings of ESIC's monthly contribution template. */
export const ESI_HEADINGS = [
  'IP Number (10 Digits)',
  'IP Name (Only alphabets and space)',
  'No of Days for which wages paid/payable during the month',
  'Total Monthly Wages',
  'Reason Code for Zero workings days (numeric only; provide 0 for all other reasons)',
  'Last Working Day (DD/MM/YYYY)',
];

/** Every cell is text, as the portal requires. A reason code is given only for zero days. */
export function esiRows(rows: EsiRow[]): string[][] {
  return [
    ESI_HEADINGS,
    ...rows.map((r) => {
      const days = Math.ceil(r.days);
      const code = days > 0 ? 0 : r.exitedOn ? 2 : 1;
      return [r.esiNumber, r.name.replace(/[^A-Za-z ]+/g, ' ').replace(/ +/g, ' ').trim(), String(days), String(Math.round(r.wages)), String(code),
        code === 2 ? r.exitedOn!.split('-').reverse().join('/') : ''];
    }),
  ];
}
