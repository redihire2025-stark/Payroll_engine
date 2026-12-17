import type jsPDFType from 'jspdf';

/**
 * jsPDF's built-in fonts have no ₹ glyph, so the payslip embeds Ubuntu
 * (public/fonts/, Ubuntu Font Licence). Fetched once and cached.
 */
let cachedFonts: { regular: string; bold: string } | null = null;

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function loadFontBase64(): Promise<{ regular: string; bold: string }> {
  if (cachedFonts) return cachedFonts;
  const [regularBuf, boldBuf] = await Promise.all([
    fetch('/fonts/Ubuntu-Regular.ttf').then((r) => r.arrayBuffer()),
    fetch('/fonts/Ubuntu-Bold.ttf').then((r) => r.arrayBuffer()),
  ]);
  cachedFonts = { regular: arrayBufferToBase64(regularBuf), bold: arrayBufferToBase64(boldBuf) };
  return cachedFonts;
}

/** Registers the "PayslipSans" family (normal + bold) on this jsPDF instance and selects it. */
export async function usePayslipFont(doc: jsPDFType): Promise<void> {
  const { regular, bold } = await loadFontBase64();
  doc.addFileToVFS('Ubuntu-Regular.ttf', regular);
  doc.addFont('Ubuntu-Regular.ttf', 'PayslipSans', 'normal');
  doc.addFileToVFS('Ubuntu-Bold.ttf', bold);
  doc.addFont('Ubuntu-Bold.ttf', 'PayslipSans', 'bold');
  doc.setFont('PayslipSans', 'normal');
}
