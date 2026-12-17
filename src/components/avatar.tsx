import type { Avatar } from "@/lib/avatar";
import { cx } from "./ui";

/**
 * A person's avatar (SPEC §4): their picture, or their initial in white on
 * their colour. Decorative: the name always stands next to it or in a label.
 */
export function AvatarCircle({ avatar, size, className }: { avatar: Avatar; size: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cx(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold leading-none text-white",
        className,
      )}
      style={{ width: size, height: size, backgroundColor: avatar.color, fontSize: Math.max(8, Math.round(size * 0.44)) }}
    >
      {avatar.image ? (
        // A small, already scaled picture from our own route: no image optimisation needed.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatar.image} alt="" width={size} height={size} className="h-full w-full object-cover" />
      ) : (
        avatar.initial
      )}
    </span>
  );
}
