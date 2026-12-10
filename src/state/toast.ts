import { create } from 'zustand';

export interface ToastItem {
  id: number;
  kind: 'info' | 'success' | 'error';
  text: string;
}

interface ToastState {
  items: ToastItem[];
  push: (text: string, kind?: ToastItem['kind'], ms?: number) => void;
  dismiss: (id: number) => void;
}

let n = 0;
export const useToasts = create<ToastState>((set, get) => ({
  items: [],
  push: (text, kind = 'info', ms = 4200) => {
    const id = ++n;
    set({ items: [...get().items.slice(-3), { id, kind, text }] });
    setTimeout(() => get().dismiss(id), ms);
  },
  dismiss: (id) => set({ items: get().items.filter((t) => t.id !== id) }),
}));

export const toast = {
  info: (t: string) => useToasts.getState().push(t, 'info'),
  success: (t: string) => useToasts.getState().push(t, 'success'),
  error: (t: string) => useToasts.getState().push(t, 'error', 7000),
};
