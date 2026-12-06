import { DateField } from "~/components/date-field";
import { Floating } from "~/components/overlays";
import { Button, Input } from "~/components/ui";
import { t } from "~/i18n";
import type { LetterDoc } from "~/lib/types";

/** The letter's place and date, opened from them on the page. */
export function DatePopover({
  anchor,
  doc,
  onClose,
  update,
}: {
  anchor: HTMLElement;
  doc: LetterDoc;
  onClose: () => void;
  update: (change: (d: LetterDoc) => LetterDoc, coalesce?: string) => void;
}) {
  return (
    <Floating
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      anchor={anchor}
      placement="bottom-end"
      gap={8}
      role="dialog"
      autoFocus
      label={t("Lieu et date de la lettre", "Place and date of the letter")}
      className="w-72 flex-col gap-2 rounded-lg border border-line bg-surface p-3 shadow-md open:flex"
    >
      {() => (
        <>
          <div className="text-sm font-medium text-ink-2">
            {t("Lieu et date de la lettre", "Place and date of the letter")}
          </div>
          <Input
            value={doc.place}
            aria-label={t("Lieu", "Place")}
            placeholder={t("Lieu", "Place")}
            onChange={(e) =>
              update((d) => ({ ...d, place: e.target.value }), "place")
            }
          />
          <DateField
            value={doc.date}
            prefer="near"
            onChange={(date) => update((d) => ({ ...d, date }))}
          />
          <div className="flex justify-end">
            <Button size="sm" variant="primary" onClick={onClose}>
              OK
            </Button>
          </div>
        </>
      )}
    </Floating>
  );
}
