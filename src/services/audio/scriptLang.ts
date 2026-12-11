/** Scripts we can recognise from the text itself, with the speech language used to read them. */
const SCRIPTS: { lang: string; name: string; re: RegExp }[] = [
  { lang: 'ta-IN', name: 'Tamil', re: /[஀-௿]/g },
  { lang: 'hi-IN', name: 'Hindi', re: /[ऀ-ॿ]/g },
  { lang: 'te-IN', name: 'Telugu', re: /[ఀ-౿]/g },
  { lang: 'kn-IN', name: 'Kannada', re: /[ಀ-೿]/g },
  { lang: 'ml-IN', name: 'Malayalam', re: /[ഀ-ൿ]/g },
  { lang: 'bn-IN', name: 'Bengali', re: /[ঀ-৿]/g },
];

const LETTERS = /[\p{L}\p{M}]/gu;

/**
 * Speech language for text written mostly in a non-Latin Indic script, or null when the text should be
 * read with the user's chosen voice. Without this, Tamil would be fed to an English voice.
 */
export function detectScriptLang(text: string): { lang: string; name: string } | null {
  const total = text.match(LETTERS)?.length ?? 0;
  if (total === 0) return null;
  let best: { lang: string; name: string } | null = null;
  let bestN = 0;
  for (const s of SCRIPTS) {
    const n = text.match(s.re)?.length ?? 0;
    if (n > bestN) {
      best = { lang: s.lang, name: s.name };
      bestN = n;
    }
  }
  return best && bestN / total >= 0.4 ? best : null;
}

/** Does a voice/language tag such as "ta-IN" or "ta_IN" belong to the same language as `lang`? */
export function sameLanguage(a: string | null | undefined, b: string): boolean {
  return !!a && a.toLowerCase().split(/[-_]/)[0] === b.toLowerCase().split(/[-_]/)[0];
}
