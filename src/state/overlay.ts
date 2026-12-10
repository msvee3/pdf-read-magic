import { create } from 'zustand';

/** Counts open dialogs/sheets so the native ad banner can step aside. */
export const useOverlay = create<{ count: number; inc: () => void; dec: () => void }>((set) => ({
  count: 0,
  inc: () => set((s) => ({ count: s.count + 1 })),
  dec: () => set((s) => ({ count: Math.max(0, s.count - 1) })),
}));
