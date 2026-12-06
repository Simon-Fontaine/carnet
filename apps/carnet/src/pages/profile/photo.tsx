/**
 * The optional photo: cropped to a square in the middle, made small (a CV
 * prints it about 2 cm wide) and kept inside the profile as a data: URL.
 * Nothing leaves the browser.
 */
import { useRef, useState } from "react";
import { toast, undoToast } from "~/components/overlays";
import { Button } from "~/components/ui";
import { t } from "~/i18n";

const SIDE = 360;
const LIMIT = 600_000;

async function squarePhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.min(SIDE, side);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas");
    // A transparent picture gets a white background, as on paper.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(
      image,
      (image.naturalWidth - side) / 2,
      (image.naturalHeight - side) * 0.25,
      side,
      side,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    for (const quality of [0.88, 0.8, 0.7, 0.6]) {
      const data = canvas.toDataURL("image/jpeg", quality);
      if (data.length <= LIMIT) return data;
    }
    throw new Error("size");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function PhotoField({
  value,
  onChange,
}: {
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (file: File) => {
    setBusy(true);
    try {
      onChange(await squarePhoto(file));
    } catch {
      toast(
        t(
          "Cette image ne peut pas être lue. Essayez une photo JPEG ou PNG.",
          "This picture can't be read. Try a JPEG or PNG photo.",
        ),
        { tone: "error" },
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-4">
      <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line bg-sunken text-center text-xs text-ink-3">
        {value ? (
          <img
            src={value}
            alt={t("Votre photo", "Your photo")}
            className="size-full object-cover"
          />
        ) : (
          t("Pas de photo", "No photo")
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void pick(file);
            }}
          />
          <Button
            size="sm"
            icon="upload"
            busy={busy}
            onClick={() => input.current?.click()}
          >
            {value
              ? t("Changer de photo", "Change photo")
              : t("Ajouter une photo", "Add a photo")}
          </Button>
          {value && (
            <Button
              size="sm"
              variant="ghost"
              icon="trash"
              onClick={() => {
                const before = value;
                onChange(undefined);
                undoToast(t("Photo retirée", "Photo removed"), () =>
                  onChange(before),
                );
              }}
            >
              {t("Retirer", "Remove")}
            </Button>
          )}
        </div>
        <p className="text-sm text-ink-3">
          {t(
            "Facultative, recadrée en carré. Elle n'apparaît que sur les CV où vous l'activez.",
            "Optional, cropped square. It only shows on the CVs where you switch it on.",
          )}
        </p>
      </div>
    </div>
  );
}
