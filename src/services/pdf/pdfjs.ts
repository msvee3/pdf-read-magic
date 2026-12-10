import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const base = import.meta.env.BASE_URL;

export class PdfPasswordError extends Error {
  constructor(message = 'This PDF is password-protected and no password was entered.') {
    super(message);
    this.name = 'PdfPasswordError';
  }
}
export class PdfCorruptError extends Error {
  constructor(detail?: string) {
    super(`This PDF is damaged or not a valid PDF${detail ? ` (${detail})` : ''}.`);
    this.name = 'PdfCorruptError';
  }
}

/** Asks the user for a password. Resolves null when they cancel. Registered by the UI. */
export type PasswordPrompter = (fileName: string, wasIncorrect: boolean) => Promise<string | null>;
let prompter: PasswordPrompter = async () => null;
export const setPasswordPrompter = (p: PasswordPrompter) => {
  prompter = p;
};

/** Passwords entered this session, kept in memory only (never stored) so a document can be re-opened. */
const passwordCache = new Map<string, string>();
export const forgetPassword = (key: string) => passwordCache.delete(key);

export interface OpenOptions {
  /** shown in the password dialog */
  name?: string;
  /** remembers the password for this session under this key (e.g. the document id) */
  cacheKey?: string;
}

/** Open a PDF from bytes. The buffer is copied so callers can keep using theirs. */
export async function openPdf(data: ArrayBuffer | Uint8Array, opts: OpenOptions = {}): Promise<PDFDocumentProxy> {
  const bytes = data instanceof Uint8Array ? data.slice() : new Uint8Array(data.slice(0));
  let cancelled = false;
  let entered: string | null = null;
  try {
    const task = pdfjs.getDocument({
      data: bytes,
      cMapUrl: `${base}pdfjs/cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${base}pdfjs/standard_fonts/`,
      enableXfa: false,
    });
    task.onPassword = (update: (pw: string) => void, reason: number) => {
      const incorrect = reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD;
      const cached = opts.cacheKey ? passwordCache.get(opts.cacheKey) : undefined;
      if (cached && !incorrect) return update(cached);
      void prompter(opts.name ?? 'This PDF', incorrect).then((pw) => {
        if (pw === null) {
          cancelled = true;
          void task.destroy();
        } else {
          entered = pw;
          update(pw);
        }
      });
    };
    const doc = await task.promise;
    if (entered !== null && opts.cacheKey) passwordCache.set(opts.cacheKey, entered);
    return doc;
  } catch (e) {
    if (cancelled) throw new PdfPasswordError();
    const name = (e as { name?: string })?.name;
    if (name === 'PasswordException') throw new PdfPasswordError();
    if (name === 'InvalidPDFException' || name === 'FormatError' || name === 'MissingPDFException') {
      throw new PdfCorruptError((e as Error).message);
    }
    throw e;
  }
}

export { pdfjs };
