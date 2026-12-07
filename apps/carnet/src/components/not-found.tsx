import { t } from "~/i18n";
import { Link } from "~/router";

export function NotFound({ message }: { message?: string }) {
  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="font-display text-2xl font-semibold tracking-tight">
        {t("notFound.pageNotFound")}
      </h1>
      <p className="text-ink-2">
        {message ?? t("notFound.thisAddressLeadsNowhereOr")}
      </p>
      <Link
        href="/"
        className="inline-block py-1 font-medium text-accent underline-offset-2 hover:underline"
      >
        {t("notFound.backToTheStart")}
      </Link>
    </div>
  );
}
