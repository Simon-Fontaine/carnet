import { Icon } from "~/components/icons";
import { Checkbox } from "~/components/ui";
import { t } from "~/i18n";
import { Link } from "~/router";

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
      <Link
        href="/profile#contact"
        className="inline-flex min-h-6 items-center gap-2 text-accent underline-offset-2 hover:underline"
      >
        <Icon name="plus" size="sm" />
        {t("Ajouter un numéro au profil", "Add a phone number to the profile")}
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
