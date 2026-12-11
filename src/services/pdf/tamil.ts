/**
 * Tamil text recovery for PDF extraction.
 *
 * Many PDF producers (Word, LibreOffice, Chromium, …) write Tamil glyph by glyph in *visual* order and
 * pdf.js reports the text exactly like that. Tamil draws three vowel signs to the LEFT of their consonant
 * (ெ ே ை), so extracted text has them *before* the consonant, while Unicode – and therefore fonts, speech
 * engines, search and copy/paste – expects the consonant first:
 *
 *   visual (extracted)   logical (correct)
 *   ெ ப ர ி ய            ப ெ ர ி ய        (பெரிய)
 *   த ி ை ர             த ி ர ை          (…ரை)
 *   ன ் ை ன             ன ் ன ை          (…ன்னை – the sign goes before the LAST consonant of a cluster)
 *
 * The two-part vowels are additionally split into their left and right halves:
 *   ெ C ா → C ொ    ே C ா → C ோ    ெ C ௗ → C ௌ
 *
 * Whether a document is in visual order is decided statistically (see `looksVisualOrder`) because logical
 * order text must be left untouched.
 */

const SIGN_E = 0x0bc6; // ெ
const SIGN_EE = 0x0bc7; // ே
const SIGN_AI = 0x0bc8; // ை
const SIGN_AA = 0x0bbe; // ா
const AU_LENGTH_MARK = 0x0bd7; // ௗ
const SIGN_O = 'ொ'; // ொ
const SIGN_OO = 'ோ'; // ோ
const SIGN_AU = 'ௌ'; // ௌ

const isPrefixSign = (c: number) => c === SIGN_E || c === SIGN_EE || c === SIGN_AI;
const isConsonant = (c: number) => c >= 0x0b95 && c <= 0x0bb9;

const TAMIL = /[஀-௿]/;

export function hasTamil(text: string): boolean {
  return TAMIL.test(text);
}

/**
 * True when the text has Tamil prefix vowel signs that no consonant precedes. That cannot happen in
 * correctly ordered text (a sign always follows the consonant it belongs to), so even a handful of such
 * "orphans" – at the start of a word, after a pulli, after another vowel sign – reveals visual order.
 */
export function looksVisualOrder(texts: Iterable<string>): boolean {
  let signs = 0;
  let orphans = 0;
  for (const t of texts) {
    if (!hasTamil(t)) continue;
    for (let i = 0; i < t.length; i++) {
      if (!isPrefixSign(t.charCodeAt(i))) continue;
      signs++;
      if (i === 0 || !isConsonant(t.charCodeAt(i - 1))) orphans++;
    }
  }
  return orphans >= 1 && orphans / signs >= 0.15;
}

const KA = 0x0b95; // க
const THA = 0x0ba4; // த
const SIGN_I = 0x0bbf; // ி

/**
 * Some PDFs store letter+ி as one combined glyph and tell the reader that this glyph is just the bare
 * letter. The mark is then missing from the text layer itself (எதிரே → எதரே, நிற்கிறான் → நற்கறான்), and
 * nothing in the file says where it belonged – only OCR can recover it. கி and தி are among the most common
 * syllables in Tamil, so a long text that has essentially none of them has lost its marks.
 */
export function marksLookMissing(texts: Iterable<string>): boolean {
  let bare = 0;
  let marked = 0;
  for (const t of texts) {
    if (!hasTamil(t)) continue;
    for (let i = 0; i < t.length; i++) {
      const c = t.charCodeAt(i);
      if (c !== KA && c !== THA) continue;
      bare++;
      if (t.charCodeAt(i + 1) === SIGN_I) marked++;
    }
  }
  return bare >= 80 && marked / bare < 0.01;
}

/** Convert visual-order Tamil to logical Unicode order. Non-Tamil text passes through unchanged. */
export function visualToLogicalTamil(text: string): string {
  if (!hasTamil(text)) return text;
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (isPrefixSign(c) && isConsonant(text.charCodeAt(i + 1))) {
      const consonant = text[i + 1];
      const right = text.charCodeAt(i + 2);
      if (c === SIGN_E && right === SIGN_AA) {
        out += consonant + SIGN_O;
        i += 2;
      } else if (c === SIGN_EE && right === SIGN_AA) {
        out += consonant + SIGN_OO;
        i += 2;
      } else if (c === SIGN_E && right === AU_LENGTH_MARK) {
        out += consonant + SIGN_AU;
        i += 2;
      } else {
        out += consonant + text[i];
        i += 1;
      }
      continue;
    }
    out += text[i];
  }
  return out;
}
