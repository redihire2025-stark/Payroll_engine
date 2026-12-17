/** Parses "employee_code,date(YYYY-MM-DD),in(HH:MM),out(HH:MM)" lines, the common export of biometric devices. */
export function parsePunchCsv(text: string) {
  const rows: { code: string; date: string; in: string; out: string }[] = [];
  const bad: number[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const [code, date, tin, out = ''] = line.split(',').map((c) => c.trim());
    if (i === 0 && !/^\d{4}-/.test(date ?? '')) return; // header
    const time = /^([01]?\d|2[0-3]):[0-5]\d$/;
    if (!code || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !time.test(tin ?? '') || (out && !time.test(out))) bad.push(i + 1);
    else rows.push({ code, date, in: tin, out });
  });
  return { rows, bad };
}
