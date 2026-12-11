import { isAndroid } from './platform';

/**
 * Browser media keys / lock-screen controls (Media Session API). On Android the notification, lock screen and
 * headset buttons belong to the native read-aloud service instead, so everything here is a no-op there.
 */
/** Buttons of the system media controls (browser media keys). */
export type MediaCommand = 'play' | 'pause' | 'next' | 'previous' | 'stop';
export type MediaState = 'playing' | 'paused' | 'stopped';

const COMMANDS: MediaCommand[] = ['play', 'pause', 'next', 'previous', 'stop'];
const WEB_ACTIONS: Record<MediaCommand, MediaSessionAction> = {
  play: 'play',
  pause: 'pause',
  next: 'nexttrack',
  previous: 'previoustrack',
  stop: 'stop',
};

let lastKey = '';
let active = false;

/** Listen for presses of the system media buttons. Call once at start-up. */
export function onMediaCommand(handler: (c: MediaCommand) => void): void {
  if (isAndroid()) return;
  if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
    for (const c of COMMANDS) {
      try {
        navigator.mediaSession.setActionHandler(WEB_ACTIONS[c], () => handler(c));
      } catch {
        /* action not supported by this browser */
      }
    }
  }
}

/**
 * Show / refresh / remove the system playback controls. Cheap to call on every change: identical consecutive
 * states are ignored.
 */
export function syncMedia(state: MediaState, title: string, text: string): void {
  if (state === 'stopped') {
    if (!active) return;
    active = false;
    lastKey = '';
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'none';
      navigator.mediaSession.metadata = null;
    }
    return;
  }
  if (isAndroid()) return;
  const snippet = text.replace(/\s+/g, ' ').trim().slice(0, 120);
  const playing = state === 'playing';
  const key = `${playing}|${title}|${snippet}`;
  if (key === lastKey) return;
  lastKey = key;
  active = true;
  if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
    navigator.mediaSession.metadata = new MediaMetadata({ title: snippet || title, artist: title, album: 'ReadEase' });
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }
}
