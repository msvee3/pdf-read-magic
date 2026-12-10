/**
 * Text extracted from PDFs is untrusted. It is only ever rendered through React
 * text nodes (never innerHTML), and is additionally normalised here so control
 * characters, bidi overrides and zero-width characters cannot be used to spoof
 * content or break layout / speech.
 */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const BIDI_AND_INVISIBLE = /[​-‏‪-‮⁠-⁤⁦-⁩﻿￹-￼]/g;

export function sanitizeText(input: string): string {
  return input
    .replace(CONTROL, '')
    .replace(BIDI_AND_INVISIBLE, '')
    .replace(/­/g, '') // soft hyphen
    .replace(/[  -   　]/g, ' ')
    .replace(/ﬀ/g, 'ff')
    .replace(/ﬁ/g, 'fi')
    .replace(/ﬂ/g, 'fl')
    .replace(/ﬃ/g, 'ffi')
    .replace(/ﬄ/g, 'ffl')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/** Escape a string for safe inclusion in an HTML document (used for exports). */
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Make a safe file name for downloads / filesystem. */
export function safeFileName(name: string): string {
  return name.replace(/[^\w.\- ]+/g, '_').replace(/\s+/g, ' ').slice(0, 120) || 'file';
}
