import { create } from 'zustand';
import { setPasswordPrompter } from '@/services/pdf/pdfjs';

interface Request {
  name: string;
  incorrect: boolean;
  resolve: (pw: string | null) => void;
}

interface PasswordState {
  current: Request | null;
  queue: Request[];
  answer: (pw: string | null) => void;
}

export const usePasswordPrompt = create<PasswordState>((set, get) => ({
  current: null,
  queue: [],
  answer: (pw) => {
    const cur = get().current;
    cur?.resolve(pw);
    const [next, ...rest] = get().queue;
    set({ current: next ?? null, queue: rest });
  },
}));

// the PDF layer asks; this store shows the dialog. Requests are queued so several imports never overlap.
setPasswordPrompter(
  (name, incorrect) =>
    new Promise<string | null>((resolve) => {
      const req: Request = { name, incorrect, resolve };
      const s = usePasswordPrompt.getState();
      if (s.current) usePasswordPrompt.setState({ queue: [...s.queue, req] });
      else usePasswordPrompt.setState({ current: req });
    }),
);
