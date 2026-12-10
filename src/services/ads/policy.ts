export type InterstitialTrigger = 'document-completed' | 'library-return';

export interface PolicyOptions {
  /** minimum gap between two interstitials */
  minIntervalMs: number;
  /** nothing is shown during the first minutes of an app session */
  warmupMs: number;
  /** cooldown after a document import */
  importCooldownMs: number;
  /** reading time required since the last ad before a "library-return" ad */
  minReadingMs: number;
  maxPerSession: number;
  maxPerDay: number;
}

export const DEFAULT_POLICY: PolicyOptions = {
  minIntervalMs: 5 * 60_000,
  warmupMs: 2 * 60_000,
  importCooldownMs: 3 * 60_000,
  minReadingMs: 4 * 60_000,
  maxPerSession: 3,
  maxPerDay: 6,
};

export interface PolicyContext {
  now: number;
  trigger: InterstitialTrigger;
  ttsActive: boolean;
  /** user is actively inside the reader */
  inReader: boolean;
  consentOk: boolean;
  adLoaded: boolean;
  appVisible: boolean;
}

/**
 * Pure decision logic for full-screen ads. Interstitials only appear at natural
 * breaks, never while reading / listening, never right after an import, and
 * are frequency-capped per interval, session and day.
 */
export class InterstitialPolicy {
  private sessionStart: number;
  private lastShown: number | null;
  private shownThisSession = 0;
  private shownToday: { day: string; n: number };
  private lastImport: number | null = null;
  private readingSinceAd = 0;

  constructor(
    private opts: PolicyOptions = DEFAULT_POLICY,
    now = Date.now(),
    persisted?: { lastShown: number | null; day: string; n: number },
  ) {
    this.sessionStart = now;
    this.lastShown = persisted?.lastShown ?? null;
    this.shownToday = persisted ? { day: persisted.day, n: persisted.n } : { day: '', n: 0 };
  }

  recordImport(now: number) {
    this.lastImport = now;
  }
  recordReading(ms: number) {
    this.readingSinceAd += ms;
  }
  recordShown(now: number, day: string) {
    this.lastShown = now;
    this.shownThisSession++;
    this.readingSinceAd = 0;
    this.shownToday = this.shownToday.day === day ? { day, n: this.shownToday.n + 1 } : { day, n: 1 };
  }
  persisted(day: string) {
    return {
      lastShown: this.lastShown,
      day: this.shownToday.day || day,
      n: this.shownToday.n,
    };
  }

  canShow(ctx: PolicyContext, day: string): boolean {
    const o = this.opts;
    if (!ctx.consentOk || !ctx.adLoaded || !ctx.appVisible) return false;
    if (ctx.ttsActive || ctx.inReader) return false;
    if (ctx.now - this.sessionStart < o.warmupMs) return false;
    if (this.lastImport !== null && ctx.now - this.lastImport < o.importCooldownMs) return false;
    if (this.lastShown !== null && ctx.now - this.lastShown < o.minIntervalMs) return false;
    if (this.shownThisSession >= o.maxPerSession) return false;
    const today = this.shownToday.day === day ? this.shownToday.n : 0;
    if (today >= o.maxPerDay) return false;
    if (ctx.trigger === 'library-return' && this.readingSinceAd < o.minReadingMs) return false;
    return true;
  }
}
