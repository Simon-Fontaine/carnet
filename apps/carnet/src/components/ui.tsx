/**
 * The small building blocks. Sizes: controls are 32 px high (28 px small),
 * 8 px round; text inside is 14 px (13 px small).
 */

import { cn } from "@carnet/core/cn";
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  KeyboardEvent,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { t } from "~/i18n";
import { channelLabel, channels } from "~/lib/vocab";
import { Link } from "~/router";
import { Icon, type IconName } from "./icons";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "dangerSolid";
type Size = "sm" | "md";

const variants: Record<Variant, string> = {
  primary:
    "bg-accent text-accent-ink hover:bg-accent-hover shadow-sm disabled:opacity-50",
  secondary:
    "bg-surface text-ink border border-line hover:bg-hover hover:border-line-strong shadow-sm disabled:opacity-50",
  ghost: "text-ink-2 hover:text-ink hover:bg-hover disabled:opacity-40",
  danger: "text-red hover:bg-red-soft disabled:opacity-40",
  dangerSolid:
    "bg-red text-accent-ink hover:bg-red/90 shadow-sm disabled:opacity-50",
};

const sizes: Record<Size, string> = {
  sm: "h-7 px-2.5 gap-1.5 text-sm",
  md: "h-8 px-3 gap-2 text-base",
};

export function buttonClass(
  variant: Variant = "secondary",
  size: Size = "md",
  extra?: string,
) {
  return cn(
    "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-md font-medium transition-colors duration-150",
    variants[variant],
    sizes[size],
    extra,
  );
}

export function Button({
  variant = "secondary",
  size = "md",
  icon,
  busy,
  className,
  children,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  busy?: boolean;
}) {
  return (
    <button
      type={type}
      className={buttonClass(variant, size, className)}
      disabled={busy || props.disabled}
      {...props}
    >
      {busy ? (
        <Spinner size={size === "sm" ? 13 : 15} />
      ) : (
        icon && <Icon name={icon} size={size} />
      )}
      {children}
    </button>
  );
}

export function ButtonLink({
  href,
  variant = "secondary",
  size = "md",
  icon,
  className,
  children,
  ...props
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  className?: string;
  children?: ReactNode;
  download?: boolean | string;
  target?: string;
}) {
  const content = (
    <>
      {icon && <Icon name={icon} size={size} />}
      {children}
    </>
  );
  if (/^https?:/.test(href) || props.download !== undefined)
    return (
      <a
        href={href}
        className={buttonClass(variant, size, className)}
        {...(/^https?:/.test(href)
          ? { target: "_blank", rel: "noreferrer" }
          : {})}
        {...props}
      >
        {content}
      </a>
    );
  return (
    <Link
      href={href}
      className={buttonClass(variant, size, className)}
      {...props}
    >
      {content}
    </Link>
  );
}

export function IconButton({
  icon,
  label,
  size = "md",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: IconName;
  label: string;
  size?: Size;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md text-ink-3 transition-colors duration-150 hover:bg-hover hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent",
        size === "sm" ? "size-7" : "size-8",
        className,
      )}
      {...props}
    >
      <Icon name={icon} size={size} />
    </button>
  );
}

export function Spinner({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className="animate-spin"
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="3"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

const control =
  "min-w-0 rounded-md border border-line bg-surface px-2.5 text-base text-ink shadow-sm transition-colors duration-150 hover:border-line-strong focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:bg-sunken disabled:text-ink-2";

export function Input({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(control, "h-8", className)} {...props} />;
}

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        control,
        "min-h-16 resize-none py-1.5 leading-relaxed field-sizing-content",
        className,
      )}
      {...props}
    />
  );
}

export function Select({
  size = "md",
  className,
  children,
  ...props
}: Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> & { size?: Size }) {
  return (
    <span className={cn("relative block", className)}>
      <select
        className={cn(
          control,
          size === "sm" ? "h-7 text-sm" : "h-8",
          "w-full cursor-pointer appearance-none pr-8",
        )}
        {...props}
      >
        {children}
      </select>
      <Icon
        name="chevronDown"
        size="sm"
        className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-ink-3"
      />
    </span>
  );
}

/** The channel of an application, from the fixed list. */
export function ChannelSelect({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const options =
    !value || channels.includes(value) ? channels : [value, ...channels];
  return (
    <Select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={className}
    >
      <option value="">{t("ui.choose")}</option>
      {options.map((c) => (
        <option key={c} value={c}>
          {channelLabel(c)}
        </option>
      ))}
    </Select>
  );
}

/** After the label of a field a form can do without; never in its placeholder. */
export function OptionalMark() {
  return <span className="font-normal text-ink-3"> {t("ui.optional")}</span>;
}

/** A label above its control; the hint or the error below it. */
export function Field({
  label,
  optional,
  hint,
  error,
  children,
  className,
}: {
  label: ReactNode;
  /** The form is complete without it: says so after the label. */
  optional?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is a child
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-sm font-medium text-ink-2">
        {label}
        {optional && <OptionalMark />}
      </span>
      {children}
      {error ? (
        <span className="text-sm text-red">{error}</span>
      ) : (
        hint && <span className="text-sm text-ink-3">{hint}</span>
      )}
    </label>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "inline-flex select-none items-start gap-2",
        disabled ? "cursor-default opacity-50" : "cursor-pointer",
        className,
      )}
    >
      {/* One line high: the box stays on the first line of a long label. */}
      <span className="flex h-[1lh] shrink-0 items-center">
        <span
          className={cn(
            "relative flex size-4 items-center justify-center rounded-xs border transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
            checked
              ? "border-accent bg-accent text-accent-ink"
              : "border-ink-3/60 bg-surface hover:border-ink-2",
          )}
        >
          <input
            type="checkbox"
            className="absolute inset-0 cursor-pointer opacity-0"
            checked={checked}
            disabled={disabled}
            onChange={(e) => onChange(e.target.checked)}
          />
          {checked && <Icon name="check" size="xs" />}
        </span>
      </span>
      {label && <span>{label}</span>}
    </label>
  );
}

const arrowSteps: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/**
 * In a radio group, where a key moves the choice from option `index` of `n`:
 * the arrows go round, Home and End to the ends; -1 for any other key.
 */
function arrowTarget(key: string, index: number, n: number) {
  if (key === "Home") return 0;
  if (key === "End") return n - 1;
  const step = arrowSteps[key];
  return step ? (index + step + n) % n : -1;
}

/** Moves the choice and the focus with the keyboard, as a radio group does. */
function radioKeys<T>(
  event: KeyboardEvent<HTMLButtonElement>,
  index: number,
  options: { value: T }[],
  onChange: (value: T) => void,
) {
  const to = arrowTarget(event.key, index, options.length);
  if (to < 0) return;
  event.preventDefault();
  onChange(options[to].value);
  const buttons = event.currentTarget.parentElement?.children;
  (buttons?.[to] as HTMLElement | undefined)?.focus();
}

type SegmentedOption<T> = { value: T; title?: string; lang?: string } & (
  | { label: ReactNode; icon?: undefined }
  /** Shown as the icon alone; the label names it. */
  | { label: string; icon: IconName }
);

/**
 * One choice among a few, all in view (a radio group). Tab reaches the
 * chosen option; the arrow keys move the choice.
 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = "md",
  fullWidth = false,
  className,
  label,
}: {
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
  size?: Size;
  /** Share the full width evenly across every option. */
  fullWidth?: boolean;
  className?: string;
  /** What the choice is about, for screen readers. */
  label?: string;
}) {
  const selected = options.some((o) => o.value === value);
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "rounded-md border border-line bg-sunken p-0.5",
        fullWidth ? "grid w-full auto-cols-fr grid-flow-col" : "inline-flex",
        className,
      )}
    >
      {options.map((option, index) => {
        const checked = option.value === value;
        return (
          // biome-ignore lint/a11y/useSemanticElements: a segmented control styled as buttons
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={option.icon ? option.label : undefined}
            title={option.title ?? (option.icon ? option.label : undefined)}
            lang={option.lang}
            tabIndex={checked || (!selected && index === 0) ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => radioKeys(event, index, options, onChange)}
            className={cn(
              "flex items-center justify-center rounded-xs font-medium transition-colors duration-150",
              size === "sm" ? "h-6 text-sm" : "h-7 text-base",
              option.icon ? (size === "sm" ? "w-6" : "w-7") : "px-2.5",
              fullWidth && "min-w-0 truncate",
              checked
                ? "bg-surface text-ink shadow-sm"
                : "text-ink-2 hover:text-ink",
            )}
          >
            {option.icon ? <Icon name={option.icon} size="sm" /> : option.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * One choice among many, in a form: a radio group that wraps. Square corners
 * and a radio mark, so it doesn't read as the round filters above a list.
 */
export function Choices<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  /** What the choice is about, for screen readers. */
  label: string;
  value: T;
  options: { value: T; label: string; tone?: Tone }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  const selected = options.some((o) => o.value === value);
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("flex flex-wrap gap-1.5", className)}
    >
      {options.map((option, index) => {
        const checked = option.value === value;
        const tone = option.tone ?? "accent";
        return (
          // biome-ignore lint/a11y/useSemanticElements: radios styled as buttons
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked || (!selected && index === 0) ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => radioKeys(event, index, options, onChange)}
            className={cn(
              "flex h-7 items-center gap-1.5 rounded-md border bg-surface px-2.5 text-sm transition-colors duration-150",
              checked
                ? "border-accent font-medium text-ink"
                : "border-line text-ink-2 hover:border-line-strong hover:text-ink",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "flex size-3.5 shrink-0 items-center justify-center rounded-full border",
                ringTones[tone],
              )}
            >
              {checked && (
                <span className={cn("size-1.5 rounded-full", dotTones[tone])} />
              )}
            </span>
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** A filter above a list: a round chip, on or off, with how many it keeps. */
export function FilterChip({
  pressed,
  onClick,
  tone,
  count,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  /** A dot in this colour before the label. */
  tone?: Tone;
  count?: number;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-sm transition-colors",
        pressed
          ? "border-accent bg-accent-soft font-medium text-ink"
          : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink",
      )}
    >
      {tone && (
        <span
          aria-hidden
          className={cn("size-1.5 rounded-full", dotTones[tone])}
        />
      )}
      {children}
      {count !== undefined && (
        <span
          className={cn(
            "text-xs tabular-nums",
            pressed ? "text-ink-2" : "text-ink-3",
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <header className="mb-8">
      {back && (
        <Link
          href={back.href}
          className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 transition-colors hover:text-ink"
        >
          <Icon name="arrowLeft" size="sm" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            {title}
          </h1>
          {description && (
            <div className="mt-1 text-md text-ink-2">{description}</div>
          )}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        )}
      </div>
    </header>
  );
}

export function Card({
  id,
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
}: {
  id?: string;
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  const hasHeader = Boolean(title || actions);
  return (
    <section
      id={id}
      className={cn(
        "scroll-mt-24 rounded-lg border border-line bg-surface shadow-sm",
        className,
      )}
    >
      {hasHeader && (
        <header className="flex items-start justify-between gap-4 px-5 pt-4">
          <div className="min-w-0">
            {title && <h2 className="text-md font-semibold">{title}</h2>}
            {description && (
              <p className="mt-0.5 text-sm text-ink-2">{description}</p>
            )}
          </div>
          {actions && (
            <div className="-mt-1 -mr-1.5 flex items-center gap-1">
              {actions}
            </div>
          )}
        </header>
      )}
      <div
        className={cn("px-5", hasHeader ? "pt-3 pb-5" : "py-5", bodyClassName)}
      >
        {children}
      </div>
    </section>
  );
}

/**
 * Where a list will be: what goes there and how to start it. `compact` for a
 * secondary list: one quiet line in the same dashed frame.
 */
export function Empty({
  icon,
  title,
  children,
  action,
  compact,
  className,
}: {
  icon?: IconName;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  if (compact)
    return (
      <p
        className={cn(
          "rounded-lg border border-dashed border-line-strong px-4 py-5 text-center text-ink-3",
          className,
        )}
      >
        {title}
      </p>
    );
  return (
    <div
      className={cn(
        "flex flex-col items-center rounded-lg border border-dashed border-line-strong px-6 py-10 text-center",
        className,
      )}
    >
      {icon && (
        <span className="mb-3 flex size-10 items-center justify-center rounded-full bg-sunken text-ink-3">
          <Icon name={icon} size="lg" />
        </span>
      )}
      <p className="text-md font-medium">{title}</p>
      {children && (
        <div className="mt-1 max-w-sm text-base text-ink-2">{children}</div>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Badge({
  children,
  tone = "grey",
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium whitespace-nowrap",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export type Tone =
  | "grey"
  | "blue"
  | "violet"
  | "amber"
  | "green"
  | "red"
  | "accent";

export const tones: Record<Tone, string> = {
  grey: "bg-sunken text-ink-2",
  blue: "bg-blue-soft text-blue",
  violet: "bg-violet-soft text-violet",
  amber: "bg-amber-soft text-amber",
  green: "bg-green-soft text-green",
  red: "bg-red-soft text-red",
  accent: "bg-accent-soft text-accent",
};

export const dotTones: Record<Tone, string> = {
  grey: "bg-ink-3",
  blue: "bg-blue",
  violet: "bg-violet",
  amber: "bg-amber",
  green: "bg-green",
  red: "bg-red",
  accent: "bg-accent",
};

/** The ring of a radio mark in each tone (Choices). */
const ringTones: Record<Tone, string> = {
  grey: "border-ink-3",
  blue: "border-blue",
  violet: "border-violet",
  amber: "border-amber",
  green: "border-green",
  red: "border-red",
  accent: "border-accent",
};
