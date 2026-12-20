import { useState, type ReactNode } from 'react';
import * as D from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { Button, Input } from './index';
import { cn } from '@/utils/cn';
import { useUi } from '@/stores/ui';

export function Dialog({ open, onOpenChange, title, description, children, footer, wide }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <D.Content
          className={cn('fixed left-1/2 top-1/2 z-50 flex max-h-[88vh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border border-line bg-panel shadow-2xl', wide ? 'max-w-4xl' : 'max-w-lg')}
          aria-describedby={description ? undefined : undefined}
        >
          <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-3">
            <div>
              <D.Title className="font-display text-lg font-semibold text-fg">{title}</D.Title>
              {description ? <D.Description className="mt-0.5 text-sm text-muted">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
            </div>
            <D.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close">
                <X />
              </Button>
            </D.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

/** Global confirmation dialog driven by `confirmAction()` in the UI store. */
export function ConfirmHost() {
  const req = useUi((s) => s.confirmRequest);
  const close = useUi((s) => s.closeConfirm);
  const [typed, setTyped] = useState('');
  if (!req) return null;
  const blocked = !!req.typeToConfirm && typed.trim() !== req.typeToConfirm;
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) {
          setTyped('');
          close(false);
        }
      }}
      title={req.title}
      footer={
        <>
          <Button onClick={() => { setTyped(''); close(false); }}>Cancel</Button>
          <Button variant={req.danger ? 'danger' : 'primary'} disabled={blocked} onClick={() => { setTyped(''); close(true); }}>
            {req.confirmLabel ?? 'Confirm'}
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted">{req.body}</p>
      {req.typeToConfirm && (
        <label className="mt-3 block text-sm">
          Type <strong className="text-fg">{req.typeToConfirm}</strong> to confirm
          <Input className="mt-1" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
        </label>
      )}
    </Dialog>
  );
}

export function Toaster() {
  const toasts = useUi((s) => s.toasts);
  const dismiss = useUi((s) => s.dismiss);
  const tone = { info: 'border-info/50', success: 'border-success/60', warning: 'border-warning/60', danger: 'border-danger/70' };
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} role={t.tone === 'danger' ? 'alert' : 'status'} className={cn('pointer-events-auto rounded-lg border-l-4 border border-line bg-panel p-3 shadow-xl', tone[t.tone])}>
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-medium text-fg">{t.title}</p>
            <button className="text-muted hover:text-fg" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
              <X className="size-4" />
            </button>
          </div>
          {t.body && <p className="mt-1 text-xs text-muted">{t.body}</p>}
        </div>
      ))}
    </div>
  );
}
