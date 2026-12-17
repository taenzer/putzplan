"use client";

import { useRef, useState, useTransition } from "react";
import { AvatarCircle } from "@/components/avatar";
import { CheckIcon } from "@/components/icons";
import { buttonClass, cx } from "@/components/ui";
import { de } from "@/i18n/de";
import type { ActionState } from "@/lib/action";
import { AVATAR_COLOR_KEYS, AVATAR_COLORS, AVATAR_EDGE, type Avatar, type AvatarColor } from "@/lib/avatar";
import { removeAvatarAction, setAvatarColorAction, uploadAvatarAction } from "../actions";

/**
 * Profile colour and picture (SPEC §4). A colour applies at once; a picture is
 * cropped to a square and scaled down in the browser before it is uploaded.
 */
export function AvatarPicker({
  avatar,
  color,
  hasImage,
}: {
  avatar: Avatar;
  color: AvatarColor;
  hasImage: boolean;
}) {
  const [chosen, setChosen] = useState(color);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const file = useRef<HTMLInputElement>(null);
  // Show a new colour right away; the picture, if any, stays in front of it.
  const preview: Avatar = { ...avatar, color: AVATAR_COLORS[chosen] };

  const run = (action: () => Promise<ActionState>) =>
    startTransition(async () => {
      setError(null);
      const result = await action();
      if (result?.error) setError(result.error);
    });

  function pickColor(key: AvatarColor) {
    setChosen(key);
    run(() => setAvatarColorAction(key));
  }

  function upload(input: HTMLInputElement) {
    const picked = input.files?.[0];
    input.value = "";
    if (!picked) return;
    run(async () => {
      const blob = await squareImage(picked).catch(() => null);
      if (!blob) return { error: de.errors.invalid_image };
      const form = new FormData();
      form.set("image", blob, "avatar");
      return uploadAvatarAction(form);
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <span role="img" aria-label={de.account.avatarPreview} className={cx("flex", pending && "opacity-60")}>
          <AvatarCircle avatar={preview} size={72} />
        </span>
        <div className="flex flex-wrap gap-2">
          <input
            ref={file}
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => upload(e.currentTarget)}
          />
          <button
            type="button"
            disabled={pending}
            onClick={() => file.current?.click()}
            className={buttonClass("secondary", true)}
          >
            {hasImage ? de.account.avatarChange : de.account.avatarUpload}
          </button>
          {hasImage && (
            <button
              type="button"
              disabled={pending}
              onClick={() => run(removeAvatarAction)}
              className={buttonClass("ghost", true)}
            >
              {de.account.avatarRemove}
            </button>
          )}
        </div>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">{de.account.avatarColor}</legend>
        <div className="flex flex-wrap gap-2">
          {AVATAR_COLOR_KEYS.map((key) => {
            const selected = key === chosen;
            return (
              <label key={key} className="relative flex cursor-pointer">
                <input
                  type="radio"
                  name="avatarColor"
                  value={key}
                  checked={selected}
                  disabled={pending}
                  onChange={() => pickColor(key)}
                  aria-label={de.account.avatarColorLabel(de.account.avatarColors[key])}
                  className="peer sr-only"
                />
                <span
                  aria-hidden
                  className={cx(
                    "flex h-11 w-11 items-center justify-center rounded-full text-white transition",
                    "peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface",
                    selected ? "ring-2 ring-text ring-offset-2 ring-offset-surface" : "hover:scale-105",
                  )}
                  style={{ backgroundColor: AVATAR_COLORS[key] }}
                >
                  {selected && <CheckIcon width={20} height={20} strokeWidth={2.6} />}
                </span>
              </label>
            );
          })}
        </div>
        {hasImage && <p className="mt-2 text-xs text-muted">{de.account.avatarPhotoWins}</p>}
      </fieldset>

      {error && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** The middle square of a picture, scaled to AVATAR_EDGE: WebP where the browser can, else JPEG. */
async function squareImage(file: File): Promise<Blob | null> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = AVATAR_EDGE;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.imageSmoothingQuality = "high";
  context.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    AVATAR_EDGE,
    AVATAR_EDGE,
  );
  bitmap.close();
  const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
  const webp = await encode("image/webp");
  return webp?.type === "image/webp" ? webp : encode("image/jpeg");
}
