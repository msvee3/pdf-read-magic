import { useCallback } from 'react';
import { pickPdfFiles } from '@/services/platform/picker';
import { useImports } from '@/state/imports';
import { toast } from '@/state/toast';

export function useImportPicker() {
  const add = useImports((s) => s.add);
  return useCallback(async () => {
    try {
      const files = await pickPdfFiles();
      if (files.length) add(files);
    } catch (e) {
      toast.error(`Could not open the file picker: ${(e as Error).message}`);
    }
  }, [add]);
}
