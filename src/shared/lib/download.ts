// Browsers download; the Android WebView cannot, so the app opens the share sheet.
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { isNative } from './native';

export async function downloadText(filename: string, content: string, mime = 'text/csv'): Promise<void> {
  if (isNative) {
    const file = await Filesystem.writeFile({ path: filename, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: filename, url: file.uri });
    return;
  }
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** For binary files sent as base64, such as the ESI .xls. */
export async function downloadBase64(filename: string, base64: string, mime: string): Promise<void> {
  if (isNative) {
    const file = await Filesystem.writeFile({ path: filename, data: base64, directory: Directory.Cache });
    await Share.share({ title: filename, url: file.uri });
    return;
  }
  const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Saves whatever the payroll-files function returned. */
export async function downloadPayrollFile(file: { filename: string; content: string; encoding?: 'text' | 'base64' }): Promise<void> {
  if (file.encoding === 'base64') await downloadBase64(file.filename, file.content, 'application/vnd.ms-excel');
  else await downloadText(file.filename, file.content);
}
