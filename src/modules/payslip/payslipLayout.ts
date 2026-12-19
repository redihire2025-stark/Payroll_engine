// The payslip design, as drawing instructions on a US Letter page (points).
// The on-screen view and the PDF both draw from this, so they cannot differ.
import { formatINR2 } from '@/shared/lib/format';
import type { PayslipLine, PayslipModel } from './payslipModel';

export const PAGE = { width: 612, height: 792 };

export type Run = { text: string; color: string };
export type Op =
  | { type: 'text'; x: number; y: number; size: number; bold?: boolean; anchor?: 'end' | 'middle'; runs: Run[] }
  | { type: 'rect'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; radius?: number }
  | { type: 'line'; x1: number; y1: number; x2: number; y2: number; color: string; width: number; dashed?: boolean }
  | { type: 'logo'; x: number; y: number; w: number; h: number; url: string };

const BLACK = '#000000';
const DARK = '#333333';
const GRAY = '#666666';
const RULE = '#C4CBD4';
const BORDER = '#D2D5DF';
const SHADE = '#F8F8FB';
const MINT = '#EDFCF1';
const GREEN = '#5FD068';

function wrap(text: string, max: number): string[] {
  return text.split(' ').reduce<string[]>((out, word) => {
    const last = out[out.length - 1];
    if (last && `${last} ${word}`.length <= max) out[out.length - 1] = `${last} ${word}`;
    else out.push(word);
    return out;
  }, []);
}

export function layoutPayslip(m: PayslipModel): { ops: Op[]; height: number } {
  const ops: Op[] = [];
  // `top` is the top of the text box; the baseline sits 0.81 em below it
  const text = (x: number, top: number, value: string, color = BLACK, size = 9.72, extra: { bold?: boolean; anchor?: 'end' | 'middle' } = {}) =>
    ops.push({ type: 'text', x, y: top + size * 0.81, size, runs: [{ text: value, color }], ...extra });
  const dashed = (x1: number, y: number, x2: number) => ops.push({ type: 'line', x1, y1: y, x2, y2: y, color: RULE, width: 0.72, dashed: true });
  const solid = (y: number, color: string) => ops.push({ type: 'rect', x: 27.8, y, w: 556.4, h: 0.75, fill: color });

  // header
  const logoW = Math.min(130, Math.max(30, 30 * (m.logoRatio ?? 1.8)));
  const nameX = m.logoUrl ? 36 + logoW + 9 : 36;
  if (m.logoUrl) ops.push({ type: 'logo', x: 36, y: 22, w: logoW, h: 30, url: m.logoUrl });
  text(nameX, 24.2, m.companyName, DARK, 14.95, { bold: true });
  text(nameX, 42.9, m.companyLocation, GRAY);
  text(576.7, 24.6, 'Payslip For the Month', GRAY, 9.72, { anchor: 'end' });
  text(576.7, 39.1, m.month, BLACK, 11.96, { bold: true, anchor: 'end' });
  solid(61.1, RULE);

  // employee summary
  text(35.2, 78.2, 'EMPLOYEE SUMMARY', GRAY, 8.97, { bold: true });
  m.summary.forEach(([label, value], i) => {
    const top = 96.5 + i * 21.75;
    text(35.2, top, label, GRAY);
    text(149, top, ':', GRAY);
    text(158.9, top, value);
  });

  // net pay card
  ops.push({ type: 'rect', x: 379.8, y: 83.6, w: 203.1, h: 121.7, fill: '#FFFFFF', radius: 8 });
  ops.push({ type: 'rect', x: 379.8, y: 83.6, w: 203.1, h: 64.6, fill: MINT, radius: 8 });
  ops.push({ type: 'rect', x: 379.8, y: 140, w: 203.1, h: 8.2, fill: MINT });
  ops.push({ type: 'rect', x: 379.8, y: 83.6, w: 203.1, h: 121.7, stroke: RULE, radius: 8 });
  ops.push({ type: 'rect', x: 394.1, y: 97.9, w: 2.3, h: 35.3, fill: GREEN, radius: 1.1 });
  text(403.9, 100.5, formatINR2(m.netPay), BLACK, 19.5);
  text(403.9, 125.3, 'Employee Net Pay', '#658567');
  dashed(394.1, 148.5, 568.5);
  ([['Paid Days', m.paidDays, 163.2], ['LOP Days', m.lopDays, 183.4]] as const).forEach(([label, value, top]) => {
    text(395.6, top, label, GRAY);
    text(486.7, top, ':', GRAY);
    text(494.3, top, String(value));
  });

  dashed(27.7, 228.9, 584.2);
  text(36.8, 243.6, 'PF A/C Number', GRAY, 10.47);
  text(147.8, 243.6, ':', GRAY, 10.47);
  text(157.8, 243.6, m.pfNumber, BLACK, 10.47);
  text(348.6, 243.6, 'UAN', GRAY, 10.47);
  text(413.4, 243.6, ':', GRAY, 10.47);
  text(423.5, 243.6, m.uan, BLACK, 10.47);

  // earnings and deductions
  const column = (rows: PayslipLine[], x: number, amountX: number, ytdX: number) => {
    let top = 314.2;
    for (const row of rows) {
      const parts = wrap(row.label, 26);
      const extra = (parts.length - 1) * 10.4;
      parts.forEach((p, i) => text(x, top + i * 10.4, p, BLACK, 8.97));
      text(amountX, top + extra / 2, formatINR2(row.amount), BLACK, 8.97, { bold: true, anchor: 'end' });
      text(ytdX, top + extra / 2, formatINR2(row.ytd), BLACK, 8.97, { anchor: 'end' });
      top += 25.7 + extra;
    }
    return top;
  };
  const rowsEnd = Math.max(column(m.earnings, 36.9, 217.4, 294.7), column(m.deductions, 317.2, 497.7, 575.1), 339.9);
  const totalTop = rowsEnd - 8.9;
  const tableEnd = totalTop + 25.3;
  // shaded totals row: rounded at the bottom only
  ops.push({ type: 'rect', x: 26.9, y: totalTop, w: 558.2, h: 25.3, fill: SHADE, radius: 8 });
  ops.push({ type: 'rect', x: 26.9, y: totalTop, w: 558.2, h: 10, fill: SHADE });
  ops.push({ type: 'rect', x: 26.9, y: 275.7, w: 558.2, h: tableEnd - 275.7, stroke: BORDER, radius: 8 });
  ([['EARNINGS', 36.9, 217.4, 294.7], ['DEDUCTIONS', 317.2, 497.7, 575.1]] as const).forEach(([title, x, amountX, ytdX]) => {
    text(x, 287.7, title, DARK, 8.97, { bold: true });
    text(amountX, 287.7, 'AMOUNT', DARK, 8.97, { bold: true, anchor: 'end' });
    text(ytdX, 287.7, 'YTD', DARK, 8.97, { bold: true, anchor: 'end' });
    dashed(x, 304.9, ytdX);
  });
  text(37, rowsEnd, 'Gross Earnings', DARK, 8.97, { bold: true });
  text(217.4, rowsEnd, formatINR2(m.grossEarnings), BLACK, 8.97, { bold: true, anchor: 'end' });
  text(317.1, rowsEnd, 'Total Deductions', DARK, 8.97, { bold: true });
  text(497.7, rowsEnd, formatINR2(m.totalDeductions), BLACK, 8.97, { bold: true, anchor: 'end' });

  // net payable
  const net = tableEnd + 25.1;
  ops.push({ type: 'rect', x: 501.8, y: net, w: 83.3, h: 36.9, fill: MINT, radius: 8 });
  ops.push({ type: 'rect', x: 501.8, y: net, w: 10, h: 36.9, fill: MINT });
  ops.push({ type: 'rect', x: 26.9, y: net, w: 558.2, h: 36.9, stroke: BORDER, radius: 8 });
  text(37.5, net + 8.3, 'TOTAL NET PAYABLE', BLACK, 8.97, { bold: true });
  text(37.5, net + 21.2, 'Gross Earnings - Total Deductions', GRAY, 8.97);
  text(570.2, net + 13.9, formatINR2(m.netPay), BLACK, 10.47, { bold: true, anchor: 'end' });

  const words = net + 58.5;
  ops.push({
    type: 'text', x: 576.7, y: words + 8.97 * 0.81, size: 8.97, anchor: 'end',
    runs: [{ text: 'Amount In Words ', color: GRAY }, { text: `: ${m.amountInWords}`, color: BLACK }],
  });
  solid(net + 78.7, BORDER);
  text(306, net + 99.3, '-- This document has been automatically generated by Payroll OS; therefore, a signature is not required. --', GRAY, 7.48, { anchor: 'middle' });

  return { ops, height: net + 130 };
}
