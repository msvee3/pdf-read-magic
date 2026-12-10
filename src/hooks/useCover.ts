import { useEffect, useState } from 'react';

/** Object URL for a Blob, revoked automatically. */
export function useBlobUrl(blob: Blob | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return setUrl(undefined);
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => {
      setTimeout(() => URL.revokeObjectURL(u), 2000); // don't revoke while an <img> may still be loading it
    };
  }, [blob]);
  return url;
}
