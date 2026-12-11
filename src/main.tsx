import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { ads } from './services/ads';
import { hideSplash } from './services/platform/native';
import { db, requestPersistentStorage } from './services/storage/db';
import { runMigrations } from './services/storage/migrations';
import { usePrefs } from './state/prefs';
import { useTts } from './state/tts';
import './styles/index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
);

void (async () => {
  try {
    await db.open();
  } catch (e) {
    console.error('IndexedDB unavailable', e);
  }
  await usePrefs.getState().load();
  await hideSplash();
  void runMigrations();
  void requestPersistentStorage();
  void useTts.getState().loadVoices();
  void ads.init(); // consent -> SDK init (native only; no-op on web)
})();
