import { useEffect, useRef } from 'react';
import { uid } from '@/utils/misc';
import { recordReadingTime } from '@/services/storage/productivity';
import { ads } from '@/services/ads';
import { ttsController } from '@/state/tts';

/**
 * Counts active reading time for a document: the tab must be visible and the
 * user must have interacted in the last 2 minutes (or audio must be playing).
 */
export function useReadingTimer(docId: string | undefined) {
  const last = useRef(Date.now());
  useEffect(() => {
    if (!docId) return;
    const sessionId = uid();
    const start = Date.now();
    let seconds = 0;
    const touch = () => (last.current = Date.now());
    const events = ['pointerdown', 'keydown', 'scroll', 'wheel', 'touchmove'] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true, capture: true }));
    const tick = setInterval(() => {
      const active =
        document.visibilityState === 'visible' &&
        (Date.now() - last.current < 120_000 || ttsController.snapshot().state === 'playing');
      if (!active) return;
      seconds += 5;
      ads.noteReading(5000);
      if (seconds % 15 === 0) void recordReadingTime(docId, sessionId, start, seconds);
    }, 5000);
    return () => {
      clearInterval(tick);
      events.forEach((e) => window.removeEventListener(e, touch, { capture: true }));
      if (seconds > 0) void recordReadingTime(docId, sessionId, start, seconds);
    };
  }, [docId]);
}
