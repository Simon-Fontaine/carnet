/**
 * Linked application and job offer context right inside the editor's left
 * drawer: company, status, extracted offer summary (keywords, missions,
 * requirements), editable job description/offer text, and private notes.
 */
import { isSafeLink } from "@carnet/core/format";
import { Icon } from "~/components/icons";
import { InlineField } from "~/components/inline-field";
import { Badge, ButtonLink, IconButton } from "~/components/ui";
import { t } from "~/i18n";
import { updateApplication } from "~/lib/actions";
import { describe } from "~/lib/dates";
import { shownStatus } from "~/lib/insights";
import { useStore } from "~/lib/store";
import type { Application } from "~/lib/types";
import { statusInfo } from "~/lib/vocab";

export function OfferPanel({
  application,
  onClose,
}: {
  application: Application;
  onClose: () => void;
}) {
  const store = useStore();
  const status = statusInfo[shownStatus(application, store.settings)];
  const offer = application.offer;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate font-semibold">{application.company}</h2>
          {application.position && (
            <p className="truncate text-xs text-ink-3">
              {application.position}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <IconButton
            icon="x"
            size="sm"
            label={t("common.close")}
            onClick={onClose}
          />
        </div>
      </header>

      <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={status.tone}>{status.label}</Badge>
          {application.location && (
            <span className="text-ink-2">{application.location}</span>
          )}
          {offer?.contract && (
            <span className="text-ink-3">· {offer.contract}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ButtonLink
            href={`/applications/${application.id}`}
            size="sm"
            variant="secondary"
            icon="applications"
          >
            {t("editor.openApplication")}
          </ButtonLink>
          {isSafeLink(application.offerUrl) && (
            <ButtonLink
              href={application.offerUrl}
              size="sm"
              variant="ghost"
              icon="external"
            >
              {t("application.viewTheAd")}
            </ButtonLink>
          )}
        </div>

        {application.next && (
          <div className="rounded-md border border-line bg-sunken/60 px-3 py-2">
            <div className="text-xs font-medium tracking-wide text-ink-3 uppercase">
              {t("application.nextStep")}
            </div>
            <div className="mt-0.5 font-medium text-ink">
              {application.next.note || t("common.todo")}
            </div>
            {application.next.date && (
              <div className="text-xs text-ink-2">
                {describe(application.next.date, false)}
              </div>
            )}
          </div>
        )}

        {offer && (
          <div className="flex flex-col gap-3 border-t border-line pt-3">
            {offer.keywords.length > 0 && (
              <div>
                <div className="mb-1.5 text-xs font-medium tracking-wide text-ink-3 uppercase">
                  {t("ai.keywords")}
                </div>
                <div className="flex flex-wrap gap-1">
                  {offer.keywords.map((kw) => (
                    <span
                      key={kw}
                      className="rounded-full bg-sunken px-2 py-0.5 text-xs text-ink-2"
                    >
                      {kw}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {offer.missions.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-medium tracking-wide text-ink-3 uppercase">
                  {t("ai.missions")}
                </div>
                <ul className="list-disc space-y-1 pl-4 text-ink-2">
                  {offer.missions.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {offer.requirements.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-medium tracking-wide text-ink-3 uppercase">
                  {t("editor.requirements")}
                </div>
                <ul className="list-disc space-y-1 pl-4 text-ink-2">
                  {offer.requirements.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="border-t border-line pt-3">
          <InlineField
            label={t("common.description")}
            multiline
            value={application.description}
            placeholder={t("editor.pasteOfferOrJobNotes")}
            onSave={(description) =>
              updateApplication(application.id, { description })
            }
          />
        </div>

        <div className="border-t border-line pt-3">
          <InlineField
            label={t("common.notes")}
            multiline
            value={application.notes}
            onSave={(notes) => updateApplication(application.id, { notes })}
          />
          <p className="mt-1 flex items-center gap-1 text-xs text-ink-3">
            <Icon name="lock" size="xs" />
            {t("application.forMeOnlyNeverPrinted")}
          </p>
        </div>
      </div>
    </div>
  );
}
