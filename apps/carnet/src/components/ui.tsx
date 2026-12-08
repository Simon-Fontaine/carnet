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
  Ref,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { t } from "~/i18n";
import { channelLabel, channels } from "~/lib/vocab";
import { Link } from "~/router";
import { Icon, type IconName } from "./icons";
import styles from "./ui.module.css";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "dangerSolid";
type Size = "sm" | "md";

const variants: Record<Variant, string> = {
  primary: styles.buttonPrimary,
  secondary: styles.buttonSecondary,
  ghost: styles.buttonGhost,
  danger: styles.buttonDanger,
  dangerSolid: styles.buttonDangerSolid,
};

const sizes: Record<Size, string> = {
  sm: styles.buttonSm,
  md: styles.buttonMd,
};

export function buttonClass(
  variant: Variant = "secondary",
  size: Size = "md",
  extra?: string,
) {
  return cn(styles.button, variants[variant], sizes[size], extra);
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
  ref,
  title,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: IconName;
  label: string;
  size?: Size;
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={title === undefined ? label : title || undefined}
      className={cn(
        styles.iconButton,
        size === "sm" ? styles.iconButtonSm : styles.iconButtonMd,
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
      data-spinner=""
      className={styles.spinner}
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

export function Input({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input className={cn(styles.control, styles.input, className)} {...props} />
  );
}

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(styles.control, styles.textarea, className)}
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
    <span className={cn(styles.selectWrap, className)}>
      <select
        className={cn(
          styles.control,
          styles.select,
          size === "sm" && styles.selectSm,
        )}
        {...props}
      >
        {children}
      </select>
      <Icon name="chevronDown" size="sm" className={styles.selectCaret} />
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
  return <span className={styles.optionalMark}> {t("ui.optional")}</span>;
}

/** A label above its control; the hint or the error below it. */
export function Field({
  label,
  optional,
  hint,
  error,
  htmlFor,
  children,
  className,
}: {
  label: ReactNode;
  /** The form is complete without it: says so after the label. */
  optional?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  /** Labels this control only, for a field made of several (a phone and its code). */
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  const text = (
    <>
      {label}
      {optional && <OptionalMark />}
    </>
  );
  const below = error ? (
    <span className={styles.fieldError}>{error}</span>
  ) : (
    hint && <span className={styles.fieldHint}>{hint}</span>
  );
  if (htmlFor)
    return (
      <div className={cn(styles.field, className)}>
        <label htmlFor={htmlFor} className={styles.fieldLabel}>
          {text}
        </label>
        {children}
        {below}
      </div>
    );
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is a child
    <label className={cn(styles.field, className)}>
      <span className={styles.fieldLabel}>{text}</span>
      {children}
      {below}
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
      data-disabled={disabled ? "" : undefined}
      className={cn(styles.checkbox, className)}
    >
      {/* One line high: the box stays on the first line of a long label. */}
      <span className={styles.checkboxLine}>
        <span
          data-checked={checked ? "" : undefined}
          className={styles.checkboxBox}
        >
          <input
            type="checkbox"
            className={styles.checkboxInput}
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
      data-full={fullWidth ? "" : undefined}
      className={cn(styles.segmented, className)}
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
            data-size={size}
            data-icon-only={option.icon ? "" : undefined}
            data-full={fullWidth ? "" : undefined}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => radioKeys(event, index, options, onChange)}
            className={styles.segmentedBtn}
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
      className={cn(styles.choices, className)}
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
            className={styles.choiceBtn}
          >
            <span aria-hidden data-tone={tone} className={styles.choiceRing}>
              {checked && <span className={styles.choiceDot} />}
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
      className={styles.chip}
    >
      {tone && <span aria-hidden data-tone={tone} className={styles.chipDot} />}
      {children}
      {count !== undefined && <span className={styles.chipCount}>{count}</span>}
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
    <header className={styles.pageHeader}>
      {back && (
        <Link href={back.href} className={styles.backLink}>
          <Icon name="arrowLeft" size="sm" />
          {back.label}
        </Link>
      )}
      <div className={styles.pageHeaderRow}>
        <div className={styles.pageHeaderMain}>
          <h1 className={styles.pageTitle}>{title}</h1>
          {description && (
            <div className={styles.pageDescription}>{description}</div>
          )}
        </div>
        {actions && <div className={styles.pageActions}>{actions}</div>}
      </div>
    </header>
  );
}

export function Card({
  id,
  title,
  description,
  actions,
  flush,
  children,
  className,
  bodyClassName,
}: {
  id?: string;
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Divided card whose header sits above full-bleed rows separated by a rule. */
  flush?: boolean;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  const hasHeader = Boolean(title || actions);
  return (
    <section
      id={id}
      data-flush={flush ? "" : undefined}
      className={cn(styles.card, className)}
    >
      {hasHeader && (
        <header className={styles.cardHeader}>
          <div className={styles.cardHeaderMain}>
            {title && <h2 className={styles.cardTitle}>{title}</h2>}
            {description && (
              <p className={styles.cardDescription}>{description}</p>
            )}
          </div>
          {actions && <div className={styles.cardActions}>{actions}</div>}
        </header>
      )}
      <div
        className={cn(
          hasHeader ? styles.cardBodyWithHeader : styles.cardBody,
          bodyClassName,
        )}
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
    return <p className={cn(styles.emptyCompact, className)}>{title}</p>;
  return (
    <div className={cn(styles.empty, className)}>
      {icon && (
        <span className={styles.emptyIcon}>
          <Icon name={icon} size="lg" />
        </span>
      )}
      <p className={styles.emptyTitle}>{title}</p>
      {children && <div className={styles.emptyText}>{children}</div>}
      {action && <div className={styles.emptyAction}>{action}</div>}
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
    <span className={cn(styles.badge, tones[tone], className)}>{children}</span>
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
  grey: styles.toneGrey,
  blue: styles.toneBlue,
  violet: styles.toneViolet,
  amber: styles.toneAmber,
  green: styles.toneGreen,
  red: styles.toneRed,
  accent: styles.toneAccent,
};

export const dotTones: Record<Tone, string> = {
  grey: styles.dotGrey,
  blue: styles.dotBlue,
  violet: styles.dotViolet,
  amber: styles.dotAmber,
  green: styles.dotGreen,
  red: styles.dotRed,
  accent: styles.dotAccent,
};
