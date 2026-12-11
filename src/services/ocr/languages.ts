export const OCR_LANGUAGES: { code: string; label: string }[] = [
  { code: 'eng', label: 'English' },
  { code: 'spa', label: 'Spanish' },
  { code: 'fra', label: 'French' },
  { code: 'deu', label: 'German' },
  { code: 'ita', label: 'Italian' },
  { code: 'por', label: 'Portuguese' },
  { code: 'nld', label: 'Dutch' },
  { code: 'rus', label: 'Russian' },
  { code: 'hin', label: 'Hindi' },
  { code: 'tam', label: 'Tamil' },
  { code: 'tel', label: 'Telugu' },
  { code: 'kan', label: 'Kannada' },
  { code: 'mal', label: 'Malayalam' },
  { code: 'ben', label: 'Bengali' },
  { code: 'ara', label: 'Arabic' },
  { code: 'jpn', label: 'Japanese' },
  { code: 'chi_sim', label: 'Chinese (Simplified)' },
];

/** English ships inside the app (works fully offline). Other languages download their data once. */
export function ocrNeedsNetwork(langs: string[]): boolean {
  return langs.some((l) => l !== 'eng') || langs.length === 0;
}

