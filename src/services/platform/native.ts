import { App } from '@capacitor/app';
import { Share } from '@capacitor/share';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { SplashScreen } from '@capacitor/splash-screen';
import { Style, StatusBar } from '@capacitor/status-bar';
import { isAndroid, isNative } from './platform';
import { safeFileName } from '@/utils/sanitize';

export async function applyNativeTheme(theme: string): Promise<void> {
  if (!isNative()) return;
  const dark = theme === 'dark' || theme === 'midnight';
  const colors: Record<string, string> = {
    light: '#f6f5fb',
    dark: '#0f0f17',
    sepia: '#efe6d2',
    midnight: '#000000',
    forest: '#e8f0e6',
  };
  try {
    await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
    if (isAndroid()) await StatusBar.setBackgroundColor({ color: colors[theme] ?? '#f6f5fb' });
  } catch {
    /* status bar unavailable */
  }
}

export async function hideSplash(): Promise<void> {
  if (!isNative()) return;
  try {
    await SplashScreen.hide({ fadeOutDuration: 200 });
  } catch {
    /* ignore */
  }
}

type BackHandler = () => boolean;
const handlers: BackHandler[] = [];

/** Register a handler for the hardware back button. Return true when handled. Last registered runs first. */
export function pushBackHandler(h: BackHandler): () => void {
  handlers.push(h);
  return () => {
    const i = handlers.lastIndexOf(h);
    if (i >= 0) handlers.splice(i, 1);
  };
}

export function initBackButton(opts: { canGoBack: () => boolean; goBack: () => void }): () => void {
  if (!isNative()) return () => {};
  const sub = App.addListener('backButton', () => {
    for (let i = handlers.length - 1; i >= 0; i--) if (handlers[i]()) return;
    if (opts.canGoBack()) opts.goBack();
    else void App.exitApp();
  });
  return () => void sub.then((s) => s.remove());
}

/** Share or download a file. Native: write to cache + system share sheet. Web: download. */
export async function shareOrDownload(name: string, data: Blob | string, mime: string, title: string): Promise<void> {
  const fileName = safeFileName(name);
  const blob = typeof data === 'string' ? new Blob([data], { type: mime }) : data;
  if (isNative()) {
    const b64 = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onerror = () => rej(r.error);
      r.onload = () => res(String(r.result).split(',')[1] ?? '');
      r.readAsDataURL(blob);
    });
    const { uri } = await Filesystem.writeFile({ path: `exports/${fileName}`, data: b64, directory: Directory.Cache, recursive: true });
    await Share.share({ title, url: uri, dialogTitle: title });
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
