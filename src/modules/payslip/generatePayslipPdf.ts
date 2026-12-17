import type jsPDFType from 'jspdf';
import { layoutPayslip } from './payslipLayout';
import type { PayslipModel } from './payslipModel';
import { usePayslipFont } from './payslipPdfFonts';

/** jsPDF cannot embed every image type (SVG, WebP), so the logo is redrawn as a PNG. Null if it cannot be loaded. */
function loadLogo(url: string): Promise<{ data: string; ratio: number } | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 300;
      canvas.height = img.naturalHeight || 150;
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve({ data: canvas.toDataURL('image/png'), ratio: canvas.width / canvas.height });
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** Expects a document made with { unit: 'pt', format: 'letter' }. */
export async function buildPayslipPdf(doc: jsPDFType, model: PayslipModel): Promise<jsPDFType> {
  await usePayslipFont(doc);
  for (const op of layoutPayslip(model).ops) {
    if (op.type === 'rect') {
      if (op.fill) doc.setFillColor(op.fill);
      if (op.stroke) doc.setDrawColor(op.stroke);
      doc.setLineWidth(0.75);
      const style = op.fill ? 'F' : 'S';
      if (op.radius) doc.roundedRect(op.x, op.y, op.w, op.h, op.radius, op.radius, style);
      else doc.rect(op.x, op.y, op.w, op.h, style);
    } else if (op.type === 'line') {
      doc.setDrawColor(op.color);
      doc.setLineWidth(op.width);
      doc.setLineDashPattern(op.dashed ? [1.8, 0.9] : [], 0);
      doc.line(op.x1, op.y1, op.x2, op.y2);
      doc.setLineDashPattern([], 0);
    } else if (op.type === 'logo') {
      const logo = await loadLogo(op.url);
      if (!logo) continue;
      const w = Math.min(op.w, op.h * logo.ratio);
      const h = w / logo.ratio;
      doc.addImage(logo.data, 'PNG', op.x, op.y + (op.h - h) / 2, w, h);
    } else {
      doc.setFont('PayslipSans', op.bold ? 'bold' : 'normal');
      doc.setFontSize(op.size);
      const total = op.runs.reduce((sum, r) => sum + doc.getTextWidth(r.text), 0);
      let x = op.x - (op.anchor === 'end' ? total : op.anchor === 'middle' ? total / 2 : 0);
      for (const run of op.runs) {
        doc.setTextColor(run.color);
        doc.text(run.text, x, op.y);
        x += doc.getTextWidth(run.text);
      }
    }
  }
  return doc;
}
