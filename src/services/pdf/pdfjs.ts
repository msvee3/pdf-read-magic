import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const base = import.meta.env.BASE_URL;

export class PdfPasswordError extends Error {
  constructor() {
    super('This PDF is password-protected. Password-protected PDFs are not supported yet.');
    this.name = 'PdfPasswordError';
  }
}
export class PdfCorruptError extends Error {
  constructor(detail?: string) {
    super(`This PDF is damaged or not a valid PDF${detail ? ` (${detail})` : ''}.`);
    this.name = 'PdfCorruptError';
  }
}

/** Open a PDF from bytes. The buffer is copied so callers can keep using theirs. */
export async function openPdf(data: ArrayBuffer | Uint8Array): Promise<PDFDocumentProxy> {
  const bytes = data instanceof Uint8Array ? data.slice() : new Uint8Array(data.slice(0));
  try {
    const task = pdfjs.getDocument({
      data: bytes,
      cMapUrl: `${base}pdfjs/cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${base}pdfjs/standard_fonts/`,
      enableXfa: false,
    });
    return await task.promise;
  } catch (e) {
    const name = (e as { name?: string })?.name;
    if (name === 'PasswordException') throw new PdfPasswordError();
    if (name === 'InvalidPDFException' || name === 'FormatError' || name === 'MissingPDFException') {
      throw new PdfCorruptError((e as Error).message);
    }
    throw e;
  }
}

export { pdfjs };
