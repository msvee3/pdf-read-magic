import { BarChart3, Bookmark, Home as HomeIcon, Library as LibraryIcon, Settings as SettingsIcon, UploadCloud } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Logo, Toasts, cx } from '@/components/ui';
import { PasswordDialog } from '@/components/PasswordDialog';
import { FullPlayer, MiniPlayer } from '@/features/tts/Player';
import { ads, useAds } from '@/services/ads';
import { initBackButton } from '@/services/platform/native';
import { isNative } from '@/services/platform/platform';
import { useImports } from '@/state/imports';
import { useOverlay } from '@/state/overlay';
import { sessionFlags } from '@/state/session';
import { toast } from '@/state/toast';
import { useTts } from '@/state/tts';
import Home from '@/pages/Home';
import Library from '@/pages/Library';
import Saved from '@/pages/Saved';
import Settings from '@/pages/Settings';
import Stats from '@/pages/Stats';

const Reader = lazy(() => import('@/pages/Reader'));

const NAV = [
  { to: '/', label: 'Home', icon: HomeIcon },
  { to: '/library', label: 'Library', icon: LibraryIcon },
  { to: '/saved', label: 'Saved', icon: Bookmark },
  { to: '/stats', label: 'Stats', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
];
/** Screens where a banner may be shown: never the reader, never over reading/audio controls. */
const BANNER_ROUTES = new Set(NAV.map((n) => n.to));

function useDropImport() {
  const add = useImports((s) => s.add);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types?.includes('Files');
    const enter = (e: DragEvent) => { if (hasFiles(e)) { depth++; setDragging(true); } };
    const leave = (e: DragEvent) => { if (hasFiles(e) && --depth <= 0) { depth = 0; setDragging(false); } };
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const all = Array.from(e.dataTransfer?.files ?? []);
      const pdfs = all.filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
      if (all.length > pdfs.length) toast.error(`${all.length - pdfs.length} file(s) skipped – only PDF files can be imported.`);
      if (pdfs.length) add(pdfs);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [add]);
  return dragging;
}

export default function App() {
  const loc = useLocation();
  const nav = useNavigate();
  const dragging = useDropImport();
  const bannerH = useAds((s) => s.bannerHeight);
  const adsReady = useAds((s) => s.ready);
  const ttsState = useTts((s) => s.snap.state);
  const overlays = useOverlay((s) => s.count);
  const [full, setFull] = useState(false);
  const inReader = loc.pathname.startsWith('/read/');
  const path = useRef(loc.pathname);
  path.current = loc.pathname;

  // hardware back button (Android)
  useEffect(
    () =>
      initBackButton({
        canGoBack: () => path.current !== '/',
        goBack: () => (path.current.startsWith('/read/') ? nav('/library') : nav('/')),
      }),
    [nav],
  );

  // banner: only on non-reading screens, never while audio is active or a dialog is open
  const bannerWanted = BANNER_ROUTES.has(loc.pathname) && ttsState === 'idle' && overlays === 0;
  useEffect(() => {
    ads.setBanner(bannerWanted);
  }, [bannerWanted, adsReady]);

  // interstitial: natural break = returning from the reader to the library/home
  const prev = useRef(loc.pathname);
  useEffect(() => {
    const was = prev.current;
    prev.current = loc.pathname;
    if (was.startsWith('/read/') && !loc.pathname.startsWith('/read/')) {
      const t = setTimeout(async () => {
        const shown = await ads.maybeShowInterstitial(sessionFlags.docCompleted ? 'document-completed' : 'library-return');
        if (shown) sessionFlags.docCompleted = false;
      }, 900);
      return () => clearTimeout(t);
    }
  }, [loc.pathname]);

  const hasBanner = bannerH > 0;

  return (
    <div className="flex h-full">
      {/* desktop sidebar */}
      {!inReader && (
        <aside className="safe-top hidden w-56 shrink-0 flex-col gap-1 border-r border-line bg-surface p-3 md:flex" aria-label="Main navigation">
          <div className="mb-4 flex items-center gap-2 px-2 pt-2">
            <Logo size={32} /> <span className="text-lg font-extrabold">ReadEase</span>
          </div>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => cx('flex h-11 items-center gap-3 rounded-xl px-3 font-semibold', isActive ? 'bg-accent-soft text-primary' : 'text-muted hover:bg-surface-2')}>
              <n.icon size={20} /> {n.label}
            </NavLink>
          ))}
        </aside>
      )}

      <div className="relative min-w-0 flex-1">
        <div
          className={cx('absolute inset-0 overflow-y-auto', !inReader && 'safe-top')}
          style={inReader ? undefined : { paddingBottom: 'calc(var(--ad-h) + 8px)' }}
          id="scroll-root"
        >
          <div className={cx(!inReader && 'pb-24 md:pb-4')} style={{ minHeight: inReader ? '100%' : undefined }}>
            <Suspense fallback={<div className="flex h-60 items-center justify-center text-muted">Loading…</div>}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/library" element={<Library />} />
                <Route path="/saved" element={<Saved />} />
                <Route path="/stats" element={<Stats />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/read/:id" element={<div className="fixed inset-0 z-40 bg-bg"><Reader /></div>} />
                <Route path="*" element={<Home />} />
              </Routes>
            </Suspense>
          </div>
        </div>

        {/* floating mini player on non-reader screens (never next to a banner: banners hide while audio is active) */}
        {!inReader && ttsState !== 'idle' && (
          <div className="pointer-events-none fixed inset-x-0 z-30 px-2" style={{ bottom: 'calc(var(--ad-h) + 72px + var(--sab))' }}>
            <MiniPlayer onOpenFull={() => setFull(true)} className="md:ml-60" />
          </div>
        )}

        {/* mobile bottom navigation, lifted above the native banner */}
        {!inReader && (
          <nav
            aria-label="Main navigation"
            className="safe-x fixed inset-x-0 z-30 flex border-t border-line/70 bg-surface/90 shadow-[0_-4px_20px_rgb(16_26_46/0.06)] backdrop-blur-xl md:hidden"
            style={{ bottom: 'var(--ad-h)', paddingBottom: hasBanner ? 0 : 'var(--sab)' }}
          >
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => cx('group flex h-16 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors', isActive ? 'text-primary' : 'text-muted')}>
                {({ isActive }) => (
                  <>
                    <span className={cx('flex h-8 w-14 items-center justify-center rounded-full transition-all duration-200', isActive ? 'bg-accent-soft' : 'group-active:bg-surface-2')}>
                      <n.icon size={22} strokeWidth={isActive ? 2.4 : 2} />
                    </span>
                    {n.label}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        )}
      </div>

      {dragging && (
        <div className="anim-fade pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-primary/20 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-primary bg-surface p-10 shadow-card">
            <UploadCloud size={48} className="text-primary" />
            <p className="text-lg font-bold">Drop PDFs to import</p>
          </div>
        </div>
      )}
      <FullPlayer open={full} onClose={() => setFull(false)} />
      <PasswordDialog />
      <Toasts />
      {!isNative() && <UpdatePrompt />}
    </div>
  );
}

function UpdatePrompt() {
  const [need, setNeed] = useState<null | (() => void)>(null);
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    void import('virtual:pwa-register').then(({ registerSW }) => {
      const update = registerSW({
        onNeedRefresh: () => setNeed(() => () => void update(true)),
        onOfflineReady: () => toast.info('ReadEase is ready to work offline.'),
      });
    });
  }, []);
  if (!need) return null;
  return (
    <div className="anim-rise fixed bottom-24 left-1/2 z-[65] -translate-x-1/2 rounded-2xl bg-fg px-4 py-3 text-sm text-bg shadow-card">
      A new version is available.{' '}
      <button className="ml-2 font-bold underline" onClick={need}>Update</button>
    </div>
  );
}
