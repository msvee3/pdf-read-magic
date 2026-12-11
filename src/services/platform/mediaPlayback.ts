import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { isAndroid } from './platform';

/** Buttons of the system media controls (notification, lock screen, headset, browser media keys). */
export type MediaCommand = 'play' | 'pause' | 'next' | 'previous' | 'stop';
export type MediaState = 'playing' | 'paused' | 'stopped';

interface MediaPlaybackPlugin {
  update(o: { title: string; text: string; playing: boolean }): Promise<void>;
  stop(): Promise<void>;
  addListener(event: 'action', cb: (e: { action: MediaCommand }) => void): Promise<PluginListenerHandle>;
}

/** Native side: android/app/src/main/java/com/readease/app/MediaPlaybackPlugin.java */
const Native = registerPlugin<MediaPlaybackPlugin>('MediaPlayback');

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
  if (isAndroid()) {
    void Native.addListener('action', (e) => {
      if (COMMANDS.includes(e.action)) handler(e.action);
    });
    return;
  }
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
    if (isAndroid()) void Native.stop().catch(() => undefined);
    else if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'none';
      navigator.mediaSession.metadata = null;
    }
    return;
  }
  const snippet = text.replace(/\s+/g, ' ').trim().slice(0, 120);
  const playing = state === 'playing';
  const key = `${playing}|${title}|${snippet}`;
  if (key === lastKey) return;
  lastKey = key;
  active = true;
  if (isAndroid()) {
    void Native.update({ title, text: snippet, playing }).catch(() => undefined);
  } else if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
    navigator.mediaSession.metadata = new MediaMetadata({ title: snippet || title, artist: title, album: 'ReadEase' });
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }
}
