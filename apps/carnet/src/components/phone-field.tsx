/**
 * A phone number with its country calling code. The code is picked from a
 * searchable list (by name, ISO code or "+32"), or read from what is pasted
 * or typed ("+33 6…", "0032 470…"). It hands back the stored form,
 * "+32 470 12 34 56", and reads any saved string, old ones included.
 */
import { cn } from "@carnet/core/cn";
import {
  type KeyboardEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { t, uiLang, useUiLang } from "~/i18n";
import {
  COUNTRIES,
  type Country,
  countryForNumber,
  countryOf,
  defaultCountry,
  formatNational,
  formatPhone,
  isInternational,
  parsePhone,
  SUGGESTED,
} from "~/lib/phone";
import { Icon } from "./icons";
import { Floating, usePopover } from "./overlays";
import styles from "./phone-field.module.css";
import { Input } from "./ui";

/** Country and national text for a stored value. */
function read(value: string, fallback: string) {
  const { country = fallback, national } = parsePhone(value, fallback);
  return { country, text: formatNational(country, national) };
}

export function PhoneField({
  id,
  value,
  onChange,
  onBlur,
  className,
}: {
  /** Goes on the number's input, for its label. */
  id?: string;
  value: string | undefined;
  onChange: (value: string) => void;
  onBlur?: () => void;
  className?: string;
}) {
  const fallback = useMemo(defaultCountry, []);
  const [state, setState] = useState(() => read(value ?? "", fallback));
  const { country, text } = state;
  // The last value this field handed back: a different one came from elsewhere.
  const emitted = useRef(value ?? "");
  const input = useRef<HTMLInputElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const picker = usePopover();
  const lang = useUiLang();
  const names = useMemo(
    () => new Intl.DisplayNames([lang], { type: "region" }),
    [lang],
  );
  const dial = countryOf(country)?.dial ?? "";

  useEffect(() => {
    if ((value ?? "") === emitted.current) return;
    emitted.current = value ?? "";
    setState(read(value ?? "", fallback));
  }, [value, fallback]);

  const emit = (iso: string, national: string) => {
    const next = formatPhone(iso, parsePhone(national, iso).national);
    emitted.current = next;
    onChange(next);
  };

  const type = (raw: string) => {
    if (isInternational(raw)) {
      const parsed = parsePhone(raw, country);
      // "+3" names no country yet: wait for the rest of the code.
      if (!parsed.detected || !parsed.country) {
        setState({ country, text: raw });
        return;
      }
      setState({
        country: parsed.country,
        text: formatNational(parsed.country, parsed.national),
      });
      emit(parsed.country, parsed.national);
      return;
    }
    // Countries sharing a code follow the number: "416…" is Canada's.
    const next = countryForNumber(country, parsePhone(raw, country).national);
    setState({ country: next, text: raw });
    emit(next, raw);
  };

  const choose = (iso: string) => {
    // An unfinished "+3…" gives way to the chosen code.
    const national = isInternational(text)
      ? ""
      : parsePhone(text, country).national;
    setState({ country: iso, text: formatNational(iso, national) });
    emit(iso, national);
    input.current?.focus();
  };

  return (
    <div ref={wrap} className={cn(styles.field, className)}>
      <button
        type="button"
        popoverTarget={picker.id}
        aria-expanded={picker.open}
        aria-label={t("phone.countryCode", {
          country: names.of(country) ?? country,
          dial,
        })}
        className={styles.prefix}
      >
        <span className={styles.iso}>{country}</span>
        <span className={styles.dial}>+{dial}</span>
        <Icon name="chevronDown" size="xs" className={styles.caret} />
      </button>
      <input
        ref={input}
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        maxLength={24}
        value={text}
        onChange={(e) => type(e.target.value)}
        onBlur={() => {
          if (!isInternational(text))
            setState({
              country,
              text: formatNational(country, parsePhone(text, country).national),
            });
          onBlur?.();
        }}
        className={styles.input}
      />
      <Floating
        {...picker}
        anchor={wrap}
        role="dialog"
        label={t("phone.chooseCountry")}
        autoFocus
        className={styles.panel}
      >
        {(close) => (
          <CountryList
            current={country}
            names={names}
            onChoose={(iso) => {
              close();
              choose(iso);
            }}
          />
        )}
      </Floating>
    </div>
  );
}

const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

interface Option {
  country: Country;
  name: string;
}

/** The countries matching a query: exact code first, then names that start with it. */
function matches(options: Option[], query: string): Option[] {
  const q = fold(query.trim());
  const code = /^(\+|00)?\d+$/.test(q) ? q.replace(/^(\+|00)/, "") : "";
  const rank = (o: Option) => {
    if (code) return o.country.dial === code ? 0 : 1;
    if (o.country.iso.toLowerCase() === q) return 0;
    return fold(o.name).startsWith(q) ? 1 : 2;
  };
  return options
    .filter((o) =>
      code
        ? o.country.dial.startsWith(code)
        : fold(o.name).includes(q) || o.country.iso.toLowerCase() === q,
    )
    .sort((a, b) => rank(a) - rank(b));
}

function CountryList({
  current,
  names,
  onChoose,
}: {
  current: string;
  names: Intl.DisplayNames;
  onChoose: (iso: string) => void;
}) {
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const all = useMemo(() => {
    const collator = new Intl.Collator(uiLang());
    return COUNTRIES.map((country) => ({
      country,
      name: names.of(country.iso) ?? country.iso,
    })).sort((a, b) => collator.compare(a.name, b.name));
  }, [names]);

  const groups = useMemo(() => {
    if (query.trim()) return [{ label: "", options: matches(all, query) }];
    const first = [current, ...SUGGESTED.filter((iso) => iso !== current)];
    const suggested = first
      .map((iso) => all.find((o) => o.country.iso === iso))
      .filter((o): o is Option => Boolean(o));
    return [
      { label: t("phone.suggested"), options: suggested },
      { label: t("phone.allCountries"), options: all },
    ];
  }, [all, query, current]);

  // One running index across groups, for the keyboard.
  const flat = groups.flatMap((g) => g.options);
  const index = flat.length ? Math.min(active, flat.length - 1) : 0;
  const optionId = (i: number) => `${listId}-${i}`;

  useEffect(() => {
    listRef.current
      ?.querySelector(`#${CSS.escape(optionId(index))}`)
      ?.scrollIntoView({ block: "nearest" });
  });

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const last = flat.length - 1;
    const moves: Record<string, number> = {
      ArrowDown: Math.min(index + 1, last),
      ArrowUp: Math.max(index - 1, 0),
      Home: 0,
      End: last,
    };
    if (e.key in moves) {
      e.preventDefault();
      setActive(moves[e.key] ?? 0);
    } else if (e.key === "Enter" && flat[index]) {
      e.preventDefault();
      onChoose(flat[index].country.iso);
    }
  };

  let running = 0;
  return (
    <div className={styles.picker}>
      <div className={styles.search}>
        <Input
          type="text"
          autoComplete="off"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={flat.length ? optionId(index) : undefined}
          aria-label={t("phone.searchCountry")}
          placeholder={t("phone.searchCountry")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className={styles.searchInput}
        />
      </div>
      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label={t("phone.chooseCountry")}
        className={styles.list}
      >
        {flat.length === 0 ? (
          <p className={styles.empty}>
            {t("phone.noCountry", { query: query.trim() })}
          </p>
        ) : (
          groups.map((group) => (
            <div key={group.label || "matches"} role="presentation">
              {group.label && (
                <div className={styles.groupLabel} role="presentation">
                  {group.label}
                </div>
              )}
              {group.options.map((option) => {
                const i = running++;
                const { iso, dial } = option.country;
                return (
                  <button
                    key={`${group.label}${iso}`}
                    id={optionId(i)}
                    type="button"
                    role="option"
                    aria-selected={i === index}
                    tabIndex={-1}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => onChoose(iso)}
                    className={cn(
                      styles.option,
                      i === index && styles.optionActive,
                    )}
                  >
                    <span className={styles.optionIso}>{iso}</span>
                    <span className={styles.optionName}>{option.name}</span>
                    <span className={styles.optionDial}>+{dial}</span>
                    {iso === current && (
                      <Icon name="check" size="xs" className={styles.check} />
                    )}
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
