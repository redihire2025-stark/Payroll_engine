// Small wrappers so the same code runs in a browser and in the Android app.
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { Geolocation } from '@capacitor/geolocation';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const isNative = Capacitor.isNativePlatform();

/** Where the server functions live. Same origin on the web; the deployed site URL in the app. */
export const apiBase = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/$/, '');

/** Null when location is off or refused; the server rejects the punch if the company requires it. */
export async function currentPosition(): Promise<{ lat: number; lng: number } | null> {
  try {
    const p = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10000 });
    return { lat: p.coords.latitude, lng: p.coords.longitude };
  } catch {
    return null;
  }
}

/** Opens a signed file link: a new tab on the web, the in-app browser on Android. */
export async function openUrl(url: string): Promise<void> {
  if (isNative) await Browser.open({ url });
  else window.open(url, '_blank');
}

/** Saves a generated file: a download on the web, the Android share sheet (Save to Files, Drive, WhatsApp…) in the app. */
export async function saveFile(blob: Blob, fileName: string): Promise<void> {
  if (!isNative) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return;
  }
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  const { uri } = await Filesystem.writeFile({ path: fileName, data, directory: Directory.Cache });
  await Share.share({ title: fileName, url: uri, dialogTitle: 'Save or share payslip' });
}
