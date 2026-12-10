/** Small in-memory flags shared across screens (not persisted). */
export const sessionFlags = {
  /** a document was finished during this reading session */
  docCompleted: false,
  /** a reading session happened since the last interstitial opportunity */
  readSomething: false,
};
