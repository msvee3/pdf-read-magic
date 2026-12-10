export const MAX_PDF_BYTES = 600 * 1024 * 1024; // 600 MB hard limit

export type ValidationResult = { ok: true } | { ok: false; reason: string };

/** Cheap structural validation before the file is handed to pdf.js. */
export async function validatePdfFile(file: Blob & { name?: string }): Promise<ValidationResult> {
  if (file.size === 0) return { ok: false, reason: 'The file is empty.' };
  if (file.size > MAX_PDF_BYTES) {
    return { ok: false, reason: 'The file is larger than the 600 MB limit.' };
  }
  const name = (file.name ?? '').toLowerCase();
  const typeOk = file.type === '' || file.type === 'application/pdf' || file.type === 'application/x-pdf';
  if (!typeOk && !name.endsWith('.pdf')) {
    return { ok: false, reason: 'This does not look like a PDF file.' };
  }
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const text = new TextDecoder('latin1').decode(head);
  if (!text.includes('%PDF-')) {
    return { ok: false, reason: 'Missing PDF header – the file is not a valid PDF.' };
  }
  return { ok: true };
}
