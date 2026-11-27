import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useId } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
  loading?: boolean;
}

export function Button({ variant = 'secondary', size = 'md', loading = false, disabled, children, className = '', ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      className={`button button--${variant} button--${size} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <span className="button__spinner" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

interface FieldProps {
  label: string;
  hint?: string;
  children: (id: string) => ReactNode;
}

/** A label, its control and an optional hint, wired together for screen readers. */
export function Field({ label, hint, children }: FieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {children(id)}
      {hint ? <p className="field__hint">{hint}</p> : null}
    </div>
  );
}

interface SegmentedProps<T extends string | number> {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}

export function Segmented<T extends string | number>({ label, value, options, onChange }: SegmentedProps<T>) {
  return (
    <div className="field">
      <span className="field__label" id={`${label}-label`}>
        {label}
      </span>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            className="segmented__option"
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

interface PageIntroProps {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** 'hero' shows the Pichwai lotus pond under a painted margin; 'compact' a shorter one; 'plain' a bel creeper under the title. */
  variant?: 'hero' | 'compact' | 'plain';
}

export function PageIntro({ eyebrow, title, description, actions, variant = 'plain' }: PageIntroProps) {
  const className = variant === 'plain' ? 'page-intro' : `page-intro page-intro--hero rg-hero${variant === 'compact' ? ' rg-hero--compact' : ''}`;
  return (
    <header className={className}>
      <div className="page-intro__text">
        {eyebrow ? <p className="page-intro__eyebrow">{eyebrow}</p> : null}
        <div className={variant === 'plain' ? 'rg-section-title' : undefined}>
          <h1>{title}</h1>
        </div>
        {description ? <p className="page-intro__description">{description}</p> : null}
      </div>
      {actions ? <div className="page-intro__actions">{actions}</div> : null}
    </header>
  );
}

/** A section heading with the theme's bel (flowering creeper) under it. */
export function SectionTitle({ id, title, description }: { id: string; title: string; description?: string }) {
  return (
    <div className="panel__heading">
      <div className="rg-section-title">
        <h2 id={id}>{title}</h2>
      </div>
      {description ? <p className="muted">{description}</p> : null}
    </div>
  );
}

export function Notice({ tone, children }: { tone: 'info' | 'warning' | 'error' | 'success'; children: ReactNode }) {
  return (
    <div className={`notice notice--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

/** Stable identity tint for the nth traveller. */
export function memberTint(index: number) {
  const slot = (index % 6) + 1;
  return { background: `var(--member-${slot})`, color: `var(--member-ink-${slot})` };
}

export function MemberChip({ name, index }: { name: string; index: number }) {
  return (
    <span className="member-chip" style={memberTint(index)}>
      {name}
    </span>
  );
}
