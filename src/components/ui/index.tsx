/**
 * Small component kit in the spirit of shadcn/ui (Radix primitives +
 * Tailwind), styled with the app's theme tokens.
 */
import { forwardRef, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { Slot } from '@radix-ui/react-slot';
import { AlertTriangle, Ban, FlaskConical, Hand, Info, Radio, Upload, type LucideIcon } from 'lucide-react';
import { cn } from '@/utils/cn';

// ---------------------------------------------------------------- Button

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-accent text-on-accent hover:bg-accent-2',
        secondary: 'border border-line bg-card text-fg hover:bg-hover',
        ghost: 'text-fg hover:bg-hover',
        danger: 'bg-danger text-white hover:opacity-90',
        outline: 'border border-accent text-accent hover:bg-hover',
      },
      size: { sm: 'h-7 px-2.5 text-xs', md: 'h-9 px-3.5', lg: 'h-11 px-5 text-base', icon: 'size-8 p-0' },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild, type = 'button', ...props }, ref) => {
  const C = asChild ? Slot : 'button';
  return <C ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
});
Button.displayName = 'Button';

/** Icon-only button; `label` is required so it always has an accessible name. */
export function IconButton({ label, icon: Icon, className, ...props }: Omit<ButtonProps, 'children'> & { label: string; icon: LucideIcon }) {
  return (
    <Tip label={label}>
      <Button variant="ghost" size="icon" aria-label={label} className={className} {...props}>
        <Icon />
      </Button>
    </Tip>
  );
}

// ---------------------------------------------------------------- Card

export function Card({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('rounded-lg border border-line bg-card p-4', className)} {...p}>
      {children}
    </div>
  );
}

export function CardTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('mb-3 flex items-center justify-between gap-2', className)}>
      <h2 className="font-display text-sm font-semibold tracking-wide text-fg">{children}</h2>
      {action}
    </div>
  );
}

// ---------------------------------------------------------------- Badge

const badgeVariants = cva('inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium leading-none [&_svg]:size-3', {
  variants: {
    tone: {
      neutral: 'bg-hover text-muted border border-line',
      accent: 'bg-accent/15 text-accent border border-accent/40',
      success: 'bg-success/15 text-success border border-success/40',
      warning: 'bg-warning/15 text-warning border border-warning/40',
      danger: 'bg-danger/15 text-danger border border-danger/40',
      info: 'bg-info/15 text-info border border-info/40',
    },
  },
  defaultVariants: { tone: 'neutral' },
});

export function Badge({ tone, className, children, title }: VariantProps<typeof badgeVariants> & { className?: string; children: ReactNode; title?: string }) {
  return (
    <span className={cn(badgeVariants({ tone }), className)} title={title}>
      {children}
    </span>
  );
}

/** Where a value came from. Every widget and record shows one. */
export type SourceKind = 'live' | 'manual' | 'imported' | 'simulated' | 'community' | 'unavailable';
const SOURCE: Record<SourceKind, { label: string; tone: VariantProps<typeof badgeVariants>['tone']; icon: LucideIcon; title: string }> = {
  live: { label: 'Live', tone: 'success', icon: Radio, title: 'Read from a permitted live data source.' },
  manual: { label: 'Manual', tone: 'neutral', icon: Hand, title: 'Entered by you.' },
  imported: { label: 'Imported', tone: 'info', icon: Upload, title: 'Imported from a file.' },
  simulated: { label: 'Demo data', tone: 'warning', icon: FlaskConical, title: 'Simulated for demonstration. Not real game data.' },
  community: { label: 'Community, unverified', tone: 'warning', icon: Info, title: 'From fan guides. Check it in game.' },
  unavailable: { label: 'Unavailable', tone: 'danger', icon: Ban, title: 'No permitted data source exists.' },
};

export function sourceKind(source: string | null | undefined): SourceKind {
  switch (source) {
    case 'demo': case 'simulated': return 'simulated';
    case 'import': case 'imported': case 'import-json': case 'import-csv': return 'imported';
    case 'live': return 'live';
    case 'community': return 'community';
    case 'unavailable': return 'unavailable';
    default: return 'manual';
  }
}

export function SourceBadge({ source, className }: { source: SourceKind | string; className?: string }) {
  const k = (source in SOURCE ? source : sourceKind(source)) as SourceKind;
  const s = SOURCE[k];
  const Icon = s.icon;
  return (
    <Badge tone={s.tone} className={className} title={s.title}>
      <Icon aria-hidden />
      {s.label}
    </Badge>
  );
}

// ---------------------------------------------------------------- Form controls

const control = 'h-9 w-full rounded-md border border-line bg-panel px-2.5 text-sm text-fg placeholder:text-muted focus:border-accent focus:outline-none disabled:opacity-60 aria-[invalid=true]:border-danger';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn(control, className)} {...p} />
));
Input.displayName = 'Input';

/** Number input that reports `null` for empty and never NaN. */
export function NumberInput({ value, onChange, min, max, step, className, allowEmpty = false, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & { value: number | null | undefined; onChange: (v: number | null) => void; min?: number; max?: number; step?: number; allowEmpty?: boolean }) {
  return (
    <Input
      type="number"
      inputMode="decimal"
      className={cn('tabular', className)}
      value={value ?? ''}
      min={min}
      max={max}
      step={step}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw === '') return onChange(allowEmpty ? null : 0);
        const n = Number(raw);
        if (Number.isFinite(n)) onChange(n);
      }}
      {...p}
    />
  );
}

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { options?: { value: string | number; label: string }[] }>(({ className, options, children, ...p }, ref) => (
  <select ref={ref} className={cn(control, 'pr-7', className)} {...p}>
    {options?.map((o) => (
      <option key={o.value} value={o.value}>
        {o.label}
      </option>
    ))}
    {children}
  </select>
));
Select.displayName = 'Select';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => (
  <textarea ref={ref} className={cn(control, 'h-auto min-h-[72px] py-2', className)} {...p} />
));
Textarea.displayName = 'Textarea';

/** Label + control + hint/error. Pass a render function to receive the id. */
export function Field({ label, hint, error, children, className }: { label: ReactNode; hint?: ReactNode; error?: string | null; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label htmlFor={id} className="text-xs font-medium text-muted">
        {label}
      </label>
      {children(id)}
      {error ? <p className="text-xs text-danger" role="alert">{error}</p> : hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function Switch({ checked, onCheckedChange, label, description, disabled, id: idProp }: { checked: boolean; onCheckedChange: (v: boolean) => void; label: ReactNode; description?: ReactNode; disabled?: boolean; id?: string }) {
  const auto = useId();
  const id = idProp ?? auto;
  return (
    <div className="flex items-start justify-between gap-4 py-1.5">
      <label htmlFor={id} className="min-w-0 text-sm">
        <span className="text-fg">{label}</span>
        {description && <span className="mt-0.5 block text-xs text-muted">{description}</span>}
      </label>
      <SwitchPrimitive.Root
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full border border-line bg-panel transition-colors data-[state=checked]:border-accent data-[state=checked]:bg-accent disabled:opacity-50"
      >
        <SwitchPrimitive.Thumb className="block size-3.5 translate-x-0.5 rounded-full bg-muted transition-transform data-[state=checked]:translate-x-[18px] data-[state=checked]:bg-on-accent" />
      </SwitchPrimitive.Root>
    </div>
  );
}

export function Checkbox({ checked, onChange, label, className, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; className?: string; disabled?: boolean }) {
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-2 text-sm', disabled && 'cursor-not-allowed opacity-60', className)}>
      <input type="checkbox" className="size-4 accent-[var(--nx-accent)]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

// ---------------------------------------------------------------- Tabs

export const Tabs = TabsPrimitive.Root;
export function TabsList({ children, className }: { children: ReactNode; className?: string }) {
  return <TabsPrimitive.List className={cn('mb-4 flex flex-wrap gap-1 border-b border-line', className)}>{children}</TabsPrimitive.List>;
}
export function TabsTrigger({ value, children }: { value: string; children: ReactNode }) {
  return (
    <TabsPrimitive.Trigger value={value} className="-mb-px border-b-2 border-transparent px-3 py-2 text-sm text-muted hover:text-fg data-[state=active]:border-accent data-[state=active]:text-fg">
      {children}
    </TabsPrimitive.Trigger>
  );
}
export const TabsContent = TabsPrimitive.Content;

// ---------------------------------------------------------------- Tooltip

export function Tip({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <TooltipPrimitive.Root delayDuration={350}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content sideOffset={6} className="z-50 max-w-xs rounded border border-line bg-panel px-2 py-1 text-xs text-fg shadow-lg">
          {label}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

// ---------------------------------------------------------------- Display

export function ProgressBar({ value, max = 1, label, tone = 'accent', className }: { value: number; max?: number; label: string; tone?: 'accent' | 'success' | 'warning' | 'info'; className?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const bg = { accent: 'bg-accent', success: 'bg-success', warning: 'bg-warning', info: 'bg-info' }[tone];
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} className={cn('h-2 w-full overflow-hidden rounded-full bg-panel', className)}>
      <div className={cn('h-full rounded-full transition-[width]', bg)} style={{ width: `${pct * 100}%` }} />
    </div>
  );
}

export function Stat({ label, value, sub, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="text-xs text-muted">{label}</div>
      <div className="tabular truncate font-display text-xl font-semibold text-fg">{value}</div>
      {sub && <div className="text-xs text-muted">{sub}</div>}
    </div>
  );
}

export function EmptyState({ icon: Icon = Info, title, body, action }: { icon?: LucideIcon; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line px-6 py-10 text-center">
      <Icon className="size-7 text-muted" aria-hidden />
      <p className="font-medium text-fg">{title}</p>
      {body && <div className="max-w-md text-sm text-muted">{body}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, description, actions, badges }: { title: string; description?: ReactNode; actions?: ReactNode; badges?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-display text-2xl font-semibold text-fg">{title}</h1>
          {badges}
        </div>
        {description && <p className="mt-1 max-w-3xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Explains why a live feature is switched off and what to use instead. */
export function Notice({ tone = 'info', title, children, className }: { tone?: 'info' | 'warning' | 'danger'; title: string; children?: ReactNode; className?: string }) {
  const Icon = tone === 'info' ? Info : AlertTriangle;
  const color = { info: 'border-info/40 bg-info/10', warning: 'border-warning/40 bg-warning/10', danger: 'border-danger/40 bg-danger/10' }[tone];
  const ic = { info: 'text-info', warning: 'text-warning', danger: 'text-danger' }[tone];
  return (
    <div role={tone === 'danger' ? 'alert' : 'note'} className={cn('flex gap-3 rounded-lg border p-3 text-sm', color, className)}>
      <Icon className={cn('mt-0.5 size-4 shrink-0', ic)} aria-hidden />
      <div className="min-w-0">
        <p className="font-medium text-fg">{title}</p>
        {children && <div className="mt-0.5 text-muted">{children}</div>}
      </div>
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-panel px-1.5 py-0.5 font-mono text-[11px] text-muted">{children}</kbd>;
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 p-4 text-sm text-muted">
      <span className="size-4 animate-spin rounded-full border-2 border-line border-t-accent" aria-hidden />
      {label}…
    </div>
  );
}
