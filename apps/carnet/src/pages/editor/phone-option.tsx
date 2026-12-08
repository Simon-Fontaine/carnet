import { Icon } from "~/components/icons";
import { Checkbox } from "~/components/ui";
import { t } from "~/i18n";
import { Link } from "~/router";
import styles from "./editor.module.css";

/**
 * Whether a CV or a letter shows the phone number. Without a number in the
 * profile there is nothing to show yet: the option leads to the profile.
 */
export function PhoneOption({
  hasPhone,
  checked,
  disabled,
  label,
  onChange,
}: {
  hasPhone: boolean;
  checked: boolean;
  disabled: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  if (!hasPhone && !disabled)
    return (
      <Link href="/profile#contact" className={styles.phoneLink}>
        <Icon name="plus" size="sm" />
        {t("editor.addAPhoneNumberTo")}
      </Link>
    );
  return (
    <Checkbox
      checked={hasPhone && checked}
      disabled={disabled || !hasPhone}
      onChange={onChange}
      label={label}
    />
  );
}
