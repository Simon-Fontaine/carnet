/**
 * The optional photo: cropped to a square in the middle, made small (a CV
 * prints it about 2 cm wide) and kept as a content-addressed JPEG blob in
 * IndexedDB ("files"), referenced by SHA-256 on the store.
 */
import { useRef, useState } from "react";
import { toast, undoToast } from "~/components/overlays";
import { Button } from "~/components/ui";
import { t } from "~/i18n";
import {
  removeProfilePhoto,
  restoreProfilePhoto,
  setProfilePhoto,
} from "~/lib/actions";
import { usePhotoUrl } from "~/lib/photos";

const SIDE = 360;
const LIMIT = 450_000;

async function squarePhotoBlob(file: File): Promise<Blob> {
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
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality),
      );
      if (blob && blob.size <= LIMIT) return blob;
    }
    throw new Error("size");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function PhotoField({ photoSha }: { photoSha: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const url = usePhotoUrl(photoSha);

  const pick = async (file: File) => {
    setBusy(true);
    try {
      await setProfilePhoto(await squarePhotoBlob(file));
    } catch {
      toast(t("profile.thisPictureCantBeRead"), { tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-4">
      <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line bg-sunken text-center text-xs text-ink-3">
        {url ? (
          <img
            src={url}
            alt={t("profile.yourPhoto")}
            className="size-full object-cover"
          />
        ) : (
          t("profile.noPhoto")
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
            {photoSha ? t("profile.changePhoto") : t("profile.addAPhoto")}
          </Button>
          {photoSha && (
            <Button
              size="sm"
              variant="ghost"
              icon="trash"
              onClick={() => {
                const before = removeProfilePhoto();
                undoToast(t("profile.photoRemoved"), () =>
                  restoreProfilePhoto(before),
                );
              }}
            >
              {t("common.remove")}
            </Button>
          )}
        </div>
        <p className="text-sm text-ink-3">
          {t("profile.optionalCroppedSquareItOnly")}
        </p>
      </div>
    </div>
  );
}
