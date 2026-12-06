import { t } from "~/i18n";
import { Link } from "~/router";

export function NotFound({ message }: { message?: string }) {
  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="font-display text-2xl font-semibold">
        {t("Page introuvable", "Page not found")}
      </h1>
      <p className="text-ink-2">
        {message ??
          t(
            "Cette adresse ne mène nulle part, ou ce qu'elle montrait a été supprimé.",
            "This address leads nowhere, or what it showed was deleted.",
          )}
      </p>
      <Link
        href="/"
        className="inline-block py-1 font-medium text-accent underline-offset-2 hover:underline"
      >
        {t("Retour à l'accueil", "Back to the start")}
      </Link>
    </div>
  );
}
