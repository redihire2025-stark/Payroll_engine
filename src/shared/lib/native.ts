// Small wrappers so the same code runs in a browser and in the Android app.
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { Geolocation } from '@capacitor/geolocation';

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
