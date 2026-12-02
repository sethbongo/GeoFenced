import clsx from 'clsx';
import { AlertTriangle, Inbox, Loader2, X } from 'lucide-react';
import { forwardRef, useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Link } from 'react-router-dom';
import type { AttendanceStatus, EventStatus, GeofenceResult, VerificationMethod } from '../types/api';
import { METHOD_LABEL, STATUS_LABEL } from '../utils/format';

/* ---------- Buttons ---------- */
type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
const variants: Record<Variant, string> = {
  primary: 'bg-campus text-white hover:bg-campus-dark border border-campus',
  secondary: 'bg-white text-ink border border-rule hover:border-ink-soft',
  danger: 'bg-bad text-white border border-bad hover:brightness-95',
  ghost: 'bg-transparent text-ink-soft border border-transparent hover:bg-campus-tint',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'sm' | 'md';
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={clsx(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-control)] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55',
        size === 'sm' ? 'h-8 px-3 text-sm' : 'h-10 px-4 text-[15px]',
        variants[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

/* ---------- Form fields ---------- */
export function Field({ label, error, hint, children, htmlFor, required }: { label: string; error?: string; hint?: string; children: ReactNode; htmlFor: string; required?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
        {label}
        {required && <span className="text-bad"> *</span>}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-muted">{hint}</p>}
      {error && (
        <p className="text-sm text-bad" role="alert" id={`${htmlFor}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

const controlClass = 'w-full rounded-[var(--radius-control)] border border-rule bg-white px-3 text-[15px] text-ink placeholder:text-muted/70 focus:border-campus focus:outline-none focus:ring-2 focus:ring-campus/25 aria-[invalid=true]:border-bad';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={clsx(controlClass, 'h-10', className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return (
    <select ref={ref} className={clsx(controlClass, 'h-10 pr-8', className)} {...rest}>
      {children}
    </select>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={clsx(controlClass, 'min-h-28 py-2', className)} {...rest} />;
});

/* ---------- Surfaces ---------- */
export function Panel({ title, actions, children, className, bodyClassName }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={clsx('rounded-[var(--radius-panel)] border border-rule bg-white', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-3.5">
          {title && <h2 className="text-base font-semibold text-ink">{title}</h2>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={clsx('p-5', bodyClassName)}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, description, actions, back }: { title: string; description?: ReactNode; actions?: ReactNode; back?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back}
        <h1 className="text-[26px] font-semibold leading-tight text-ink">{title}</h1>
        {description && <p className="mt-1 max-w-[70ch] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, note, tone = 'default' }: { label: string; value: ReactNode; note?: ReactNode; tone?: 'default' | 'ok' | 'bad' | 'manual' }) {
  const toneClass = { default: 'text-ink', ok: 'text-ok', bad: 'text-bad', manual: 'text-manual' }[tone];
  return (
    <div className="rounded-[var(--radius-panel)] border border-rule bg-white px-5 py-4">
      <p className="text-sm text-muted">{label}</p>
      <p className={clsx('mt-1 text-[28px] font-semibold leading-none', toneClass)}>{value}</p>
      {note && <p className="mt-2 text-xs text-muted">{note}</p>}
    </div>
  );
}

/* ---------- Status indicators ---------- */
const badgeTones = {
  neutral: 'bg-paper text-ink-soft border-rule',
  blue: 'bg-campus-tint text-campus-dark border-campus/30',
  ok: 'bg-ok-tint text-ok border-ok/30',
  bad: 'bg-bad-tint text-bad border-bad/30',
  warn: 'bg-warn-tint text-warn border-warn/30',
  manual: 'bg-manual-tint text-manual border-manual/30',
};
export type BadgeTone = keyof typeof badgeTones;

export function Badge({ tone = 'neutral', children, dot }: { tone?: BadgeTone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={clsx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium', badgeTones[tone])}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

const eventTone: Record<EventStatus, BadgeTone> = { DRAFT: 'neutral', PUBLISHED: 'blue', ACTIVE: 'ok', COMPLETED: 'neutral', CANCELLED: 'bad' };
export const EventStatusBadge = ({ status }: { status: EventStatus }) => (
  <Badge tone={eventTone[status]} dot>
    {STATUS_LABEL[status]}
  </Badge>
);
export const MethodBadge = ({ method }: { method: VerificationMethod }) => (
  <Badge tone={method === 'GPS_VERIFIED' ? 'ok' : 'manual'}>{METHOD_LABEL[method]}</Badge>
);
export const AttendanceBadge = ({ status }: { status: AttendanceStatus }) => (
  <Badge tone={status === 'PRESENT' ? 'ok' : 'bad'} dot>
    {status === 'PRESENT' ? 'Present' : 'Revoked'}
  </Badge>
);
export const GeofenceBadge = ({ result }: { result: GeofenceResult }) => (
  <Badge tone={result === 'INSIDE' ? 'ok' : result === 'OUTSIDE' ? 'bad' : 'neutral'}>
    {result === 'INSIDE' ? 'Inside venue' : result === 'OUTSIDE' ? 'Outside venue' : 'Not checked'}
  </Badge>
);

/* ---------- States ---------- */
export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-muted" role="status" aria-live="polite">
      <Loader2 className="size-5 animate-spin" aria-hidden />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <Inbox className="size-8 text-muted/70" aria-hidden />
      <p className="font-medium text-ink">{title}</p>
      {description && <p className="max-w-md text-sm text-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center" role="alert">
      <AlertTriangle className="size-7 text-bad" aria-hidden />
      <p className="max-w-md text-ink">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

/* ---------- Table ---------- */
export function Table({ head, children, caption }: { head: ReactNode; children: ReactNode; caption?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-left text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className="border-b border-rule bg-paper/60 text-muted">
          <tr>{head}</tr>
        </thead>
        <tbody className="divide-y divide-rule">{children}</tbody>
      </table>
    </div>
  );
}
export const Th = ({ children, className }: { children?: ReactNode; className?: string }) => (
  <th scope="col" className={clsx('px-4 py-2.5 font-medium', className)}>
    {children}
  </th>
);
export const Td = ({ children, className }: { children?: ReactNode; className?: string }) => <td className={clsx('px-4 py-3 align-middle', className)}>{children}</td>;

export function Pagination({ page, totalPages, total, onPage }: { page: number; totalPages: number; total: number; onPage: (p: number) => void }) {
  return (
    <nav className="flex items-center justify-between gap-3 border-t border-rule px-4 py-3 text-sm text-muted" aria-label="Pagination">
      <span>
        Page {page} of {totalPages} ({total.toLocaleString('en-PH')} results)
      </span>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </nav>
  );
}

/* ---------- Dialogs ---------- */
export function Dialog({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal?.();
    if (!open && el.open) el.close?.();
  }, [open]);
  if (!open) return null;
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      open
      className="fixed inset-0 z-[1000] m-auto w-[min(520px,calc(100vw-2rem))] rounded-[var(--radius-panel)] border border-rule bg-white p-0 text-ink shadow-xl backdrop:bg-ink/40"
    >
      <div className="flex items-start justify-between gap-4 border-b border-rule px-5 py-4">
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        <button type="button" onClick={onClose} className="rounded p-1 text-muted hover:bg-paper" aria-label="Close dialog">
          <X className="size-5" />
        </button>
      </div>
      <div className="px-5 py-4">{children}</div>
      {footer && <div className="flex justify-end gap-2 border-t border-rule px-5 py-3">{footer}</div>}
    </dialog>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel, tone = 'primary', loading, onConfirm, onClose }: { open: boolean; title: string; message: ReactNode; confirmLabel: string; tone?: 'primary' | 'danger'; loading?: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Keep as is
          </Button>
          <Button variant={tone} loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-ink-soft">{message}</div>
    </Dialog>
  );
}

/** Filter bar wrapper used above tables. */
export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3 border-b border-rule px-4 py-3 md:flex-row md:flex-wrap md:items-end">{children}</div>;
}

/** A link styled as a button (avoids nesting <button> inside <a>). */
export function ButtonLink({ to, variant = 'primary', size = 'md', icon, children, className }: { to: string; variant?: Variant; size?: 'sm' | 'md'; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Link
      to={to}
      className={clsx(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-control)] font-medium transition-colors',
        size === 'sm' ? 'h-8 px-3 text-sm' : 'h-10 px-4 text-[15px]',
        variants[variant],
        className,
      )}
    >
      {icon}
      {children}
    </Link>
  );
}
