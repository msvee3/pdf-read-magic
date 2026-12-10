import { Capacitor } from '@capacitor/core';
import { FilePicker } from '@capawesome/capacitor-file-picker';
import { isNative } from './platform';

export type PickedPdf = File;

/** Open the system file picker (native picker on Android/iOS, <input> on the web). */
export async function pickPdfFiles(): Promise<PickedPdf[]> {
  if (isNative()) {
    try {
      const { files } = await FilePicker.pickFiles({ types: ['application/pdf'], limit: 0, readData: false });
      const out: File[] = [];
      for (const f of files) {
        const blob = f.blob ?? (f.path ? await (await fetch(Capacitor.convertFileSrc(f.path))).blob() : null);
        if (blob) out.push(new File([blob], f.name, { type: 'application/pdf' }));
      }
      return out;
    } catch (e) {
      if (/cancel/i.test(String((e as Error)?.message ?? e))) return [];
      throw e;
    }
  }
  return new Promise<File[]>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/pdf,.pdf';
    input.multiple = true;
    input.style.display = 'none';
    input.onchange = () => {
      resolve(Array.from(input.files ?? []));
      input.remove();
    };
    input.oncancel = () => {
      resolve([]);
      input.remove();
    };
    document.body.appendChild(input);
    input.click();
  });
}
