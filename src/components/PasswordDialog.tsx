import { Eye, EyeOff, Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Dialog } from '@/components/ui';
import { usePasswordPrompt } from '@/state/password';

export function PasswordDialog() {
  const req = usePasswordPrompt((s) => s.current);
  const answer = usePasswordPrompt((s) => s.answer);
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  useEffect(() => {
    setPw('');
    setShow(false);
  }, [req]);
  if (!req) return null;
  return (
    <Dialog open onClose={() => answer(null)} title="Password required">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (pw) answer(pw);
        }}
      >
        <p className="mb-3 flex items-start gap-2 text-sm text-muted">
          <Lock size={16} className="mt-0.5 shrink-0" />
          <span>
            <b className="text-fg">{req.name}</b> is protected. Enter its password to open it. The password is used on this
            device only and is not saved.
          </span>
        </p>
        <div className="relative">
          <input
            autoFocus
            type={show ? 'text' : 'password'}
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            aria-label="PDF password"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="h-12 w-full rounded-xl border border-line bg-surface-2 pl-4 pr-12 outline-none focus:border-primary"
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            aria-label={show ? 'Hide password' : 'Show password'}
            className="absolute right-1 top-1 flex h-10 w-10 items-center justify-center text-muted"
          >
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
        {req.incorrect && (
          <p role="alert" className="mt-2 text-sm font-semibold text-danger">
            Incorrect password. Please try again.
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => answer(null)}>
            Cancel
          </Button>
          <Button type="submit" disabled={!pw}>
            Unlock
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
