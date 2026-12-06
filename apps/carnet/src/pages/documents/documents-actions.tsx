import { profileLanguages } from "@carnet/core/profile";
import { langName } from "@carnet/core/text";
import { useRef, useTransition } from "react";
import { FileList } from "~/components/file-list";
import { contentLangOptions } from "~/components/lang-select";
import {
  attempt,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Popover,
  toast,
  toastError,
} from "~/components/overlays";
import { Button, Empty } from "~/components/ui";
import { type Lang, t, uiLang } from "~/i18n";
import { createCv, createLetter, uploadFile } from "~/lib/actions";
import { useStore } from "~/lib/store";
import type { FileRecord } from "~/lib/types";
import { navigate } from "~/router";

/** "en français", "in English", "in Dutch"… */
const inLang = (lang: Lang) => {
  const name = langName(lang, uiLang());
  return t("documents.in", { name });
};

export function DocumentsActions({
  newCv,
  cvTemplates,
  letters,
}: {
  /** The "Nouveau CV" menu; left out while the page offers the first CV. */
  newCv: boolean;
  cvTemplates: { id: string; title: string }[];
  letters: { id: string; title: string }[];
}) {
  const store = useStore();
  const open = (create: () => string) =>
    attempt(() => navigate(`/editor/${create()}`));
  const defaultLang = uiLang();
  const extraLangs = contentLangOptions(profileLanguages(store.profile)).filter(
    (l) => l !== defaultLang,
  );
  return (
    <>
      <Popover
        align="end"
        button={(props) => (
          <Button icon="plus" {...props}>
            {t("documents.newLetter")}
          </Button>
        )}
      >
        {(close) => (
          <div className="max-h-80 overflow-y-auto">
            <MenuItem
              hint={t("documents.forAnApplicationStartFrom")}
              onSelect={() => {
                close();
                open(() => createLetter({ lang: defaultLang }));
              }}
            >
              {t("documents.blankLetter", { defaultLang: inLang(defaultLang) })}
            </MenuItem>
            {extraLangs.map((lang) => (
              <MenuItem
                key={lang}
                onSelect={() => {
                  close();
                  open(() => createLetter({ lang }));
                }}
              >
                {t("documents.blankLetter2", { lang: inLang(lang) })}
              </MenuItem>
            ))}
            {letters.length > 0 && (
              <>
                <MenuSeparator />
                <MenuLabel>
                  {t("documents.startFromALetter")}
                </MenuLabel>
                {letters.map((letter) => (
                  <MenuItem
                    key={letter.id}
                    onSelect={() => {
                      close();
                      open(() => createLetter({ fromId: letter.id }));
                    }}
                  >
                    {letter.title}
                  </MenuItem>
                ))}
              </>
            )}
          </div>
        )}
      </Popover>
      {newCv && (
        <Popover
          align="end"
          button={(props) => (
            <Button variant="primary" icon="plus" {...props}>
              {t("common.newCv")}
            </Button>
          )}
        >
          {(close) => (
            <>
              {cvTemplates.length > 0 && (
                <MenuLabel>{t("documents.startingFrom")}</MenuLabel>
              )}
              {cvTemplates.map((cv) => (
                <MenuItem
                  key={cv.id}
                  onSelect={() => {
                    close();
                    open(() =>
                      createCv({
                        fromId: cv.id,
                        title: t("documents.variant", { title: cv.title }),
                      }),
                    );
                  }}
                >
                  {cv.title}
                </MenuItem>
              ))}
              {cvTemplates.length > 0 && <MenuSeparator />}
              <MenuItem
                hint={t("documents.yourWholeProfileToSort")}
                onSelect={() => {
                  close();
                  open(() =>
                    createCv({
                      lang: defaultLang,
                      title: t("common.newCv"),
                    }),
                  );
                }}
              >
                {t("documents.fullCv", { defaultLang: inLang(defaultLang) })}
              </MenuItem>
              {extraLangs.map((lang) => (
                <MenuItem
                  key={lang}
                  onSelect={() => {
                    close();
                    open(() =>
                      createCv({
                        lang,
                        title: `CV (${lang.toUpperCase()})`,
                      }),
                    );
                  }}
                >
                  {t("documents.fullCv2", { lang: inLang(lang) })}
                </MenuItem>
              ))}
            </>
          )}
        </Popover>
      )}
    </>
  );
}

export function LibrarySection({ files }: { files: FileRecord[] }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-md font-semibold">
            {t("documents.reusableAttachments")}
          </h2>
          <p className="text-sm text-ink-3">
            {t("documents.offeredAtEachSendDiploma")}
          </p>
        </div>
        <input
          ref={input}
          type="file"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            start(async () => {
              try {
                await uploadFile({ file, role: "library" });
                toast(t("documents.attachmentAdded"));
              } catch (error) {
                toastError(error);
              }
            });
          }}
        />
        <Button
          icon="upload"
          busy={pending}
          onClick={() => input.current?.click()}
        >
          {t("common.add")}
        </Button>
      </div>
      {files.length ? (
        <div className="rounded-lg border border-line bg-surface px-4 shadow-sm">
          <FileList files={files} waitingByLabel={{}} />
        </div>
      ) : (
        <Empty
          compact
          title={t("documents.noAttachmentsYet")}
        />
      )}
    </section>
  );
}
