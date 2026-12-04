"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { de } from "@/i18n/de";
import { EyeIcon, GearIcon, HomeIcon, PauseIcon } from "./icons";
import { cx } from "./ui";

export function BottomNav({ householdId }: { householdId: string }) {
  const pathname = usePathname();
  const base = `/h/${householdId}`;
  const items = [
    { href: base, label: de.nav.home, icon: HomeIcon, exact: true },
    { href: `${base}/preview`, label: de.nav.preview, icon: EyeIcon },
    { href: `${base}/pauses`, label: de.nav.pauses, icon: PauseIcon },
    { href: `${base}/manage`, label: de.nav.manage, icon: GearIcon },
  ];
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface/95 backdrop-blur"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="mx-auto flex max-w-xl">
        {items.map(({ href, label, icon: Icon, exact }) => {
          const active = exact ? pathname === href : pathname.startsWith(href);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                className={cx(
                  "flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium",
                  active ? "text-accent" : "text-muted hover:text-text",
                )}
                aria-current={active ? "page" : undefined}
              >
                <Icon />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
